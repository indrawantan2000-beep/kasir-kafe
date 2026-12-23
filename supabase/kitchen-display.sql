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

-- Active Mahjong carts are stored on the session until checkout, so keep
-- Kitchen progress separately while the session is still running.
create table if not exists public.kds_session_item_status (
  session_id uuid not null references public.mahjong_sessions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  sent_quantity integer not null default 0,
  prep_status text not null default 'new' check (prep_status in ('new', 'preparing', 'ready')),
  updated_at timestamptz not null default now(),
  primary key (session_id, product_id)
);
alter table public.kds_session_item_status
  add column if not exists sent_quantity integer not null default 0;

revoke all on public.kds_session_item_status from anon, authenticated;

create or replace function public.kds_send_mahjong_order(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_session public.mahjong_sessions%rowtype;
  v_sent integer := 0;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Hanya Kasir/Admin yang dapat mengirim pesanan ke Kitchen.' using errcode = '42501';
  end if;

  select * into v_session
  from public.mahjong_sessions
  where id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Sesi Mahjong aktif tidak ditemukan.' using errcode = 'P0002'; end if;

  select count(*)::integer into v_sent
  from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb)) as food(item)
  join public.products p on p.id = nullif(food.item->>'product_id', '')::uuid
    and p.prep_station = 'kitchen'
  left join public.kds_session_item_status kss
    on kss.session_id = v_session.id and kss.product_id = p.id
  where greatest(0, coalesce((food.item->>'quantity')::integer, 0)) is distinct from coalesce(kss.sent_quantity, 0);

  insert into public.kds_session_item_status(session_id, product_id, sent_quantity, prep_status)
  select v_session.id, p.id,
    greatest(0, coalesce((food.item->>'quantity')::integer, 0)), 'new'
  from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb)) as food(item)
  join public.products p on p.id = nullif(food.item->>'product_id', '')::uuid
    and p.prep_station = 'kitchen'
  where greatest(0, coalesce((food.item->>'quantity')::integer, 0)) > 0
  on conflict (session_id, product_id) do update
  set sent_quantity = excluded.sent_quantity,
      prep_status = case
        when excluded.sent_quantity <> public.kds_session_item_status.sent_quantity then 'new'
        else public.kds_session_item_status.prep_status
      end,
      updated_at = now();

  return v_sent;
end;
$$;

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

create or replace function public.kds_set_item_status(p_item_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_rows integer := 0;
  v_live record;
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
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    for v_live in
      select s.id as session_id, p.id as product_id,
        (substr(md5(s.id::text || ':' || (food.item->>'product_id')), 1, 8) || '-' ||
         substr(md5(s.id::text || ':' || (food.item->>'product_id')), 9, 4) || '-' ||
         substr(md5(s.id::text || ':' || (food.item->>'product_id')), 13, 4) || '-' ||
         substr(md5(s.id::text || ':' || (food.item->>'product_id')), 17, 4) || '-' ||
         substr(md5(s.id::text || ':' || (food.item->>'product_id')), 21, 12))::uuid as ticket_id
      from public.mahjong_sessions s
      cross join lateral jsonb_array_elements(coalesce(s.food_items, '[]'::jsonb)) as food(item)
      join public.products p on p.id = nullif(food.item->>'product_id', '')::uuid
        and p.prep_station = 'kitchen'
      where s.status = 'active'
    loop
      if v_live.ticket_id = p_item_id then
        insert into public.kds_session_item_status(session_id, product_id, prep_status)
        values (v_live.session_id, v_live.product_id, p_status)
        on conflict (session_id, product_id)
        do update set prep_status = excluded.prep_status, updated_at = now();
        v_rows := 1;
        exit;
      end if;
    end loop;
  end if;
  if v_rows = 0 then
    raise exception 'Item Kitchen tidak ditemukan.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.kds_list_tickets() from public;
revoke all on function public.kds_set_item_status(uuid, text) from public;
revoke all on function public.kds_send_mahjong_order(uuid) from public;
grant execute on function public.kds_list_tickets() to authenticated;
grant execute on function public.kds_set_item_status(uuid, text) to authenticated;
grant execute on function public.kds_send_mahjong_order(uuid) to authenticated;

