-- Product routing and a kitchen-only ticket queue.
-- Apply this file in Supabase SQL Editor before using Kitchen Display.

alter table public.products
  add column if not exists prep_station text not null default 'waiter';

alter table public.products
  drop constraint if exists products_prep_station_check;
alter table public.products
  add constraint products_prep_station_check
  check (prep_station in ('kitchen', 'waiter'));

alter table public.order_items
  add column if not exists prep_station text not null default 'waiter';
alter table public.order_items
  add column if not exists prep_status text not null default 'new';

alter table public.order_items
  drop constraint if exists order_items_prep_station_check;
alter table public.order_items
  add constraint order_items_prep_station_check
  check (prep_station in ('kitchen', 'waiter'));
alter table public.order_items
  drop constraint if exists order_items_prep_status_check;
alter table public.order_items
  add constraint order_items_prep_status_check
  check (prep_status in ('new', 'preparing', 'ready'));

-- Preserve the product destination on each historical/future order line.
update public.order_items oi
set prep_station = p.prep_station,
    prep_status = 'ready'
from public.products p
where oi.product_id = p.id;

create or replace function public.set_order_item_prep_station()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.product_id is not null then
    select p.prep_station into new.prep_station
    from public.products p
    where p.id = new.product_id;
  end if;
  if new.prep_station not in ('kitchen', 'waiter') then
    new.prep_station := 'waiter';
  end if;
  return new;
end;
$$;

drop trigger if exists order_items_set_prep_station on public.order_items;
create trigger order_items_set_prep_station
before insert or update of product_id on public.order_items
for each row execute function public.set_order_item_prep_station();

-- Give administrators a dedicated Kitchen account type.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'manager', 'cashier', 'kitchen'));

-- Kitchen users cannot read raw orders or waiter line items. Tickets are
-- exposed only through this function, which returns kitchen line items only.
drop policy if exists "admins and order owners can read orders" on public.orders;
drop policy if exists "admins and employees read allowed dashboard orders" on public.orders;
drop policy if exists "authenticated users can read orders" on public.orders;
drop policy if exists "staff can read permitted orders" on public.orders;
create policy "staff can read permitted orders" on public.orders
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    ) or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'cashier')
      and created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
      and created_at < ((date_trunc('day', now() at time zone 'Asia/Bangkok') + interval '1 day') at time zone 'Asia/Bangkok')
    )
  );

drop policy if exists "admins and owners can read order items" on public.order_items;
drop policy if exists "admins and employees read allowed dashboard items" on public.order_items;
drop policy if exists "authenticated users can read order items" on public.order_items;
drop policy if exists "staff read only permitted order items" on public.order_items;
create policy "staff read only permitted order items" on public.order_items
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
    or (prep_station = 'kitchen' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'kitchen'))
    or exists (
      select 1 from public.orders o
      where o.id = order_id
        and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'cashier')
        and o.created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
        and o.created_at < ((date_trunc('day', now() at time zone 'Asia/Bangkok') + interval '1 day') at time zone 'Asia/Bangkok')
    )
  );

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
      and o.created_at >= now() - interval '18 hours'
    order by o.created_at asc, o.order_number asc, oi.id asc;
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
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'kitchen') then
    raise exception 'Akses Kitchen Display tidak diizinkan.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('new', 'preparing', 'ready') then
    raise exception 'Status pesanan tidak valid.' using errcode = '22023';
  end if;
  update public.order_items
  set prep_status = p_status
  where id = p_item_id and prep_station = 'kitchen';
  if not found then
    raise exception 'Item Kitchen tidak ditemukan.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.kds_list_tickets() from public;
revoke all on function public.kds_set_item_status(uuid, text) from public;
grant execute on function public.kds_list_tickets() to authenticated;
grant execute on function public.kds_set_item_status(uuid, text) to authenticated;

