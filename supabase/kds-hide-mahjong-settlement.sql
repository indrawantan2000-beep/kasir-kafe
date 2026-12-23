-- Prevent Mahjong menu items from being printed again as new Kitchen tickets
-- when the session is closed and billed. Take away and regular orders remain
-- visible in KDS.

create or replace function public.kds_list_tickets()
returns table (
  item_id uuid,
  order_id uuid,
  order_number bigint,
  order_type text,
  table_number integer,
  created_at timestamptz,
  product_name text,
  quantity integer,
  prep_status text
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
           o.created_at, oi.product_name, oi.quantity, oi.prep_status
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.prep_station = 'kitchen'
      and o.status <> 'cancelled'
      and coalesce(o.notes, '') <> 'Tagihan gabungan sewa Mahjong dan resto'
      and o.created_at >= now() - interval '18 hours'
    union all
    select
      (substr(md5(s.id::text || ':' || (food.item->>'product_id')), 1, 8) || '-' ||
       substr(md5(s.id::text || ':' || (food.item->>'product_id')), 9, 4) || '-' ||
       substr(md5(s.id::text || ':' || (food.item->>'product_id')), 13, 4) || '-' ||
       substr(md5(s.id::text || ':' || (food.item->>'product_id')), 17, 4) || '-' ||
       substr(md5(s.id::text || ':' || (food.item->>'product_id')), 21, 12))::uuid,
      s.id, null::bigint, 'mahjong_active'::text, mt.table_number,
      s.started_at, coalesce(food.item->>'product_name', p.name),
      kss.sent_quantity,
      coalesce(kss.prep_status, 'new')
    from public.mahjong_sessions s
    join public.mahjong_tables mt on mt.id = s.table_id
    cross join lateral jsonb_array_elements(coalesce(s.food_items, '[]'::jsonb)) as food(item)
    join public.products p on p.id = nullif(food.item->>'product_id', '')::uuid
      and p.prep_station = 'kitchen'
    left join public.kds_session_item_status kss
      on kss.session_id = s.id and kss.product_id = p.id
    where s.status = 'active'
      and coalesce(kss.sent_quantity, 0) > 0
      and s.started_at >= now() - interval '18 hours'
    order by 6 asc, 3 asc nulls first, 1 asc;
end;
$$;

revoke all on function public.kds_list_tickets() from public;
grant execute on function public.kds_list_tickets() to authenticated;
