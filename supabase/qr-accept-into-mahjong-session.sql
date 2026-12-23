-- Accept a table QR request into the existing active Mahjong session.
-- Run this migration in Supabase SQL Editor after table-qr-ordering.sql and
-- kitchen-display.sql have been applied.

create or replace function public.qr_list_cashier_orders()
returns table (
  request_id uuid, table_number integer, items jsonb, subtotal integer,
  tax integer, total integer, notes text, created_at timestamptz,
  status text, order_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses antrean pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  return query select r.id, r.table_number, r.items, r.subtotal, r.tax, r.total,
      r.notes, r.created_at, r.status, r.order_id
    from public.qr_order_requests r where r.status = 'pending'
    order by r.created_at;
end;
$$;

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

  -- Reserve stock when the cashier accepts the request, just like a menu
  -- added directly to the active Mahjong session.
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

  -- Merge requested quantities into the existing table bill.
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

  -- Kitchen tickets use the aggregate session quantity. Reset the status to
  -- new when an accepted request adds to an item already shown in KDS.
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
    set sent_quantity = excluded.sent_quantity, prep_status = 'new', updated_at = now();

  update public.qr_order_requests
  set status = 'approved', responded_at = now(), responded_by = auth.uid()
  where id = v_request.id;

  return jsonb_build_object('table_number', v_request.table_number,
    'session_id', v_session.id, 'food_items', v_food_items);
end;
$$;

revoke all on function public.qr_list_cashier_orders() from public;
revoke all on function public.qr_approve_order(uuid) from public;
grant execute on function public.qr_list_cashier_orders() to authenticated;
grant execute on function public.qr_approve_order(uuid) to authenticated;
