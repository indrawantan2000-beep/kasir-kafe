-- Switch active Mahjong sessions and carry cashier/QR remarks into Kitchen tickets.
-- Apply after mahjong-rental.sql, kitchen-display.sql, kds-session-order-batches.sql,
-- kds-ready-ordering.sql, and table-qr-ordering.sql.

alter table public.kds_session_item_batches
  add column if not exists notes text not null default '';

create or replace function public.switch_mahjong_session_table(p_session_id uuid, p_target_table_number integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_session public.mahjong_sessions%rowtype;
  v_target public.mahjong_tables%rowtype;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Hanya Kasir/Admin yang dapat memindahkan sesi.' using errcode = '42501';
  end if;

  select * into v_session from public.mahjong_sessions
  where id = p_session_id and status = 'active' for update;
  if not found then raise exception 'Sesi Mahjong aktif tidak ditemukan.' using errcode = 'P0002'; end if;

  select * into v_target from public.mahjong_tables
  where table_number = p_target_table_number and is_active for update;
  if not found then raise exception 'Meja tujuan tidak ditemukan atau tidak aktif.' using errcode = 'P0002'; end if;

  if exists (select 1 from public.mahjong_sessions
    where table_id = v_target.id and status = 'active' and id <> v_session.id) then
    raise exception 'Meja tujuan sedang dipakai.' using errcode = '23505';
  end if;

  update public.mahjong_sessions set table_id = v_target.id where id = v_session.id;
  return jsonb_build_object('session_id', v_session.id, 'table_id', v_target.id,
    'table_number', v_target.table_number, 'started_at', v_session.started_at);
end;
$$;

create or replace function public.kds_send_mahjong_order_with_remark(p_session_id uuid, p_notes text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_session public.mahjong_sessions%rowtype;
  v_item record;
  v_sent integer := 0;
  v_delta integer;
  v_remove integer;
  v_batch record;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Hanya Kasir/Admin yang dapat mengirim pesanan ke Kitchen.' using errcode = '42501';
  end if;

  select * into v_session from public.mahjong_sessions
  where id = p_session_id and status = 'active' for update;
  if not found then raise exception 'Sesi Mahjong aktif tidak ditemukan.' using errcode = 'P0002'; end if;

  for v_item in
    select p.id as product_id,
      greatest(0, coalesce((food.item->>'quantity')::integer, 0)) as desired_quantity,
      coalesce((select sum(batch.quantity) from public.kds_session_item_batches batch
        where batch.session_id = v_session.id and batch.product_id = p.id), 0)::integer as sent_quantity
    from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb)) as food(item)
    join public.products p on p.id = nullif(food.item->>'product_id', '')::uuid and p.prep_station = 'kitchen'
  loop
    v_delta := v_item.desired_quantity - v_item.sent_quantity;
    if v_delta > 0 then
      insert into public.kds_session_item_batches(session_id, product_id, quantity, prep_status, notes)
      values (v_session.id, v_item.product_id, v_delta, 'new', left(coalesce(p_notes, ''), 500));
      v_sent := v_sent + v_delta;
    elsif v_delta < 0 then
      v_remove := -v_delta;
      for v_batch in
        select id, quantity from public.kds_session_item_batches
        where session_id = v_session.id and product_id = v_item.product_id and prep_status = 'new'
        order by created_at desc, id desc for update
      loop
        exit when v_remove <= 0;
        if v_batch.quantity <= v_remove then
          delete from public.kds_session_item_batches where id = v_batch.id;
          v_remove := v_remove - v_batch.quantity;
        else
          update public.kds_session_item_batches set quantity = quantity - v_remove, updated_at = now()
          where id = v_batch.id;
          v_remove := 0;
        end if;
      end loop;
    end if;
  end loop;

  insert into public.kds_session_item_status(session_id, product_id, sent_quantity, prep_status)
  select v_session.id, batch.product_id, sum(batch.quantity)::integer, 'new'
  from public.kds_session_item_batches batch where batch.session_id = v_session.id group by batch.product_id
  on conflict (session_id, product_id) do update
    set sent_quantity = excluded.sent_quantity, updated_at = now();
  return v_sent;
end;
$$;

-- The client uses ready_at for newest-first ready tickets and notes for the checker.
drop function if exists public.kds_list_tickets();
create function public.kds_list_tickets()
returns table (
  item_id uuid, order_id uuid, order_number bigint, order_type text, table_number integer,
  created_at timestamptz, product_name text, quantity integer, prep_status text,
  ready_at timestamptz, notes text
)
language plpgsql
security definer
set search_path = public
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'kitchen') then
    raise exception 'Akses Kitchen Display tidak diizinkan.' using errcode = '42501';
  end if;
  return query
    select oi.id, o.id, o.order_number, o.order_type, o.table_number, o.created_at,
      oi.product_name, oi.quantity, oi.prep_status,
      case when oi.prep_status = 'ready' then oi.kds_status_updated_at else null::timestamptz end,
      coalesce(o.notes, '')
    from public.order_items oi join public.orders o on o.id = oi.order_id
    where oi.prep_station = 'kitchen' and o.status <> 'cancelled'
      and coalesce(o.notes, '') <> 'Tagihan gabungan sewa Mahjong dan resto'
      and o.created_at >= now() - interval '18 hours'
    union all
    select batch.id, session.id, null::bigint, 'mahjong_active'::text, mt.table_number,
      batch.created_at, coalesce(product.name, 'Menu dihapus'), batch.quantity, batch.prep_status,
      case when batch.prep_status = 'ready' then batch.updated_at else null::timestamptz end,
      coalesce(batch.notes, '')
    from public.kds_session_item_batches batch
    join public.mahjong_sessions session on session.id = batch.session_id and session.status = 'active'
    join public.mahjong_tables mt on mt.id = session.table_id
    left join public.products product on product.id = batch.product_id
    where session.started_at >= now() - interval '18 hours'
    order by 10 desc nulls last, 6 desc, 1 asc;
end;
$$;

revoke all on function public.switch_mahjong_session_table(uuid, integer) from public;
revoke all on function public.kds_send_mahjong_order_with_remark(uuid, text) from public;
revoke all on function public.kds_list_tickets() from public;
grant execute on function public.switch_mahjong_session_table(uuid, integer) to authenticated;
grant execute on function public.kds_send_mahjong_order_with_remark(uuid, text) to authenticated;
grant execute on function public.kds_list_tickets() to authenticated;
-- Send kitchen-bound QR items as new independent KDS batches when cashier accepts them.
create or replace function public.qr_approve_order(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_request public.qr_order_requests%rowtype;
  v_session public.mahjong_sessions%rowtype;
  v_item record;
  v_current record;
  v_food_items jsonb := '[]'::jsonb;
  v_current_qty integer;
  v_new_qty integer;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses persetujuan pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;

  select * into v_request from public.qr_order_requests
  where id = p_request_id and status = 'pending' for update;
  if not found then raise exception 'Pesanan QR sudah diproses atau tidak ditemukan.' using errcode = 'P0002'; end if;

  select s.* into v_session
  from public.mahjong_sessions s
  join public.mahjong_tables mt on mt.id = s.table_id
  where mt.table_number = v_request.table_number and s.status = 'active'
  for update of s;
  if not found then
    raise exception 'Meja Mahjong % belum memiliki sesi aktif. Pesanan belum diterima.', v_request.table_number using errcode = 'P0002';
  end if;

  for v_item in
    select (line.value->>'product_id')::uuid as product_id,
      sum((line.value->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(v_request.items) as line(value)
    group by (line.value->>'product_id')::uuid
    order by (line.value->>'product_id')::uuid
  loop
    update public.products set stock = coalesce(stock, 0) - v_item.quantity
    where id = v_item.product_id and is_available and coalesce(stock, 0) >= v_item.quantity;
    if not found then raise exception 'Stok menu berubah dan tidak cukup. Pesanan belum diterima.' using errcode = 'P0001'; end if;
  end loop;

  for v_current in select value from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb))
  loop
    select coalesce(sum((line.value->>'quantity')::integer), 0)::integer into v_current_qty
    from jsonb_array_elements(v_request.items) as line(value)
    where line.value->>'product_id' = v_current.value->>'product_id';
    if v_current_qty > 0 then
      v_new_qty := coalesce((v_current.value->>'quantity')::integer, 0) + v_current_qty;
      v_food_items := v_food_items || jsonb_build_array(jsonb_set(v_current.value, '{quantity}', to_jsonb(v_new_qty), true));
    else
      v_food_items := v_food_items || jsonb_build_array(v_current.value);
    end if;
  end loop;

  for v_item in
    select (line.value->>'product_id')::uuid as product_id,
      line.value->>'product_name' as product_name,
      (line.value->>'unit_price')::integer as unit_price,
      sum((line.value->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(v_request.items) as line(value)
    where not exists (
      select 1 from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb)) as existing(value)
      where existing.value->>'product_id' = line.value->>'product_id'
    )
    group by (line.value->>'product_id')::uuid, line.value->>'product_name', (line.value->>'unit_price')::integer
  loop
    v_food_items := v_food_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_item.product_id, 'product_name', v_item.product_name,
      'unit_price', v_item.unit_price, 'quantity', v_item.quantity
    ));
  end loop;

  update public.mahjong_sessions set food_items = v_food_items, food_stock_reserved = true
  where id = v_session.id;

  -- A QR approval is a distinct KDS send. Do not merge it into an older ready/preparing ticket.
  insert into public.kds_session_item_batches(session_id, product_id, quantity, prep_status, notes)
  select v_session.id, p.id, sum((requested.value->>'quantity')::integer)::integer, 'new', left(coalesce(v_request.notes, ''), 500)
  from jsonb_array_elements(v_request.items) as requested(value)
  join public.products p on p.id = nullif(requested.value->>'product_id', '')::uuid
    and p.prep_station = 'kitchen'
  group by p.id
  having sum((requested.value->>'quantity')::integer) > 0;

  insert into public.kds_session_item_status(session_id, product_id, sent_quantity, prep_status)
  select v_session.id, p.id, (food.value->>'quantity')::integer, 'new'
  from jsonb_array_elements(v_food_items) as food(value)
  join public.products p on p.id = nullif(food.value->>'product_id', '')::uuid
    and p.prep_station = 'kitchen'
  where exists (
    select 1 from jsonb_array_elements(v_request.items) as requested(value)
    where requested.value->>'product_id' = food.value->>'product_id'
  )
  on conflict (session_id, product_id) do update
    set sent_quantity = excluded.sent_quantity, updated_at = now();

  update public.qr_order_requests
  set status = 'approved', responded_at = now(), responded_by = auth.uid()
  where id = v_request.id;

  return jsonb_build_object('table_number', v_request.table_number,
    'session_id', v_session.id, 'food_items', v_food_items);
end;
$$;

revoke all on function public.qr_approve_order(uuid) from public;
grant execute on function public.qr_approve_order(uuid) to authenticated;
