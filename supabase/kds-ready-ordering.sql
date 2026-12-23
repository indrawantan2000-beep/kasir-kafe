-- Keep ready KDS tickets separate and return when each ticket entered Ready.
alter table public.order_items
  add column if not exists kds_status_updated_at timestamptz not null default now();

drop function if exists public.kds_list_tickets();
create function public.kds_list_tickets()
returns table (
  item_id uuid,
  order_id uuid,
  order_number bigint,
  order_type text,
  table_number integer,
  created_at timestamptz,
  product_name text,
  quantity integer,
  prep_status text,
  ready_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'kitchen') then
    raise exception 'Akses Kitchen Display tidak diizinkan.' using errcode = '42501';
  end if;

  return query
    select oi.id, o.id, o.order_number, o.order_type, o.table_number,
      o.created_at, oi.product_name, oi.quantity, oi.prep_status,
      case when oi.prep_status = 'ready' then oi.kds_status_updated_at else null::timestamptz end
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.prep_station = 'kitchen'
      and o.status <> 'cancelled'
      and coalesce(o.notes, '') <> 'Tagihan gabungan sewa Mahjong dan resto'
      and o.created_at >= now() - interval '18 hours'
    union all
    select batch.id, session.id, null::bigint, 'mahjong_active'::text, mt.table_number,
      batch.created_at, coalesce(product.name, 'Menu dihapus'), batch.quantity, batch.prep_status,
      case when batch.prep_status = 'ready' then batch.updated_at else null::timestamptz end
    from public.kds_session_item_batches batch
    join public.mahjong_sessions session on session.id = batch.session_id and session.status = 'active'
    join public.mahjong_tables mt on mt.id = session.table_id
    left join public.products product on product.id = batch.product_id
    where session.started_at >= now() - interval '18 hours'
    order by 10 desc nulls last, 6 desc, 1 asc;
end;
$$;

create or replace function public.kds_set_item_status(p_item_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_rows integer := 0;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'kitchen') then
    raise exception 'Akses Kitchen Display tidak diizinkan.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('new', 'preparing', 'ready') then
    raise exception 'Status pesanan tidak valid.' using errcode = '22023';
  end if;

  update public.order_items
  set prep_status = p_status, kds_status_updated_at = now()
  where id = p_item_id and prep_station = 'kitchen';
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    update public.kds_session_item_batches batch
    set prep_status = p_status, updated_at = now()
    from public.mahjong_sessions session
    where batch.id = p_item_id and batch.session_id = session.id and session.status = 'active';
    get diagnostics v_rows = row_count;
  end if;

  if v_rows = 0 then
    update public.kds_session_item_status
    set prep_status = p_status, updated_at = now()
    where (substr(md5(session_id::text || ':' || product_id::text), 1, 8) || '-' ||
      substr(md5(session_id::text || ':' || product_id::text), 9, 4) || '-' ||
      substr(md5(session_id::text || ':' || product_id::text), 13, 4) || '-' ||
      substr(md5(session_id::text || ':' || product_id::text), 17, 4) || '-' ||
      substr(md5(session_id::text || ':' || product_id::text), 21, 12))::uuid = p_item_id;
    get diagnostics v_rows = row_count;
  end if;
  if v_rows = 0 then raise exception 'Item Kitchen tidak ditemukan.' using errcode = 'P0002'; end if;
end;
$$;

revoke all on function public.kds_list_tickets() from public;
revoke all on function public.kds_set_item_status(uuid, text) from public;
grant execute on function public.kds_list_tickets() to authenticated;
grant execute on function public.kds_set_item_status(uuid, text) to authenticated;
