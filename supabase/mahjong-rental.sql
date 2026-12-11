-- Mahjong table rental, independent from restaurant dine-in tables.
create table if not exists public.mahjong_tables (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null unique check (table_number > 0),
  name text not null,
  rate_hour_1 integer not null default 60000 check (rate_hour_1 >= 0),
  rate_hour_2 integer not null default 40000 check (rate_hour_2 >= 0),
  rate_hour_3plus integer not null default 30000 check (rate_hour_3plus >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.mahjong_tables add column if not exists rate_hour_1 integer not null default 60000;
alter table public.mahjong_tables add column if not exists rate_hour_2 integer not null default 40000;
alter table public.mahjong_tables add column if not exists rate_hour_3plus integer not null default 30000;

update public.mahjong_tables
set rate_hour_1 = case when table_number between 7 and 10 then 80000 else 60000 end,
    rate_hour_2 = case when table_number between 7 and 10 then 65000 else 40000 end,
    rate_hour_3plus = case when table_number between 7 and 10 then 50000 else 30000 end
where rate_hour_1 = 0 or rate_hour_2 = 0 or rate_hour_3plus = 0;

create table if not exists public.mahjong_sessions (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.mahjong_tables(id),
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  rate_hour_1 integer not null check (rate_hour_1 >= 0),
  rate_hour_2 integer not null check (rate_hour_2 >= 0),
  rate_hour_3plus integer not null check (rate_hour_3plus >= 0),
  total_amount integer not null default 0 check (total_amount >= 0),
  created_by uuid not null default auth.uid() references auth.users(id),
  notes text,
  food_items jsonb not null default '[]'::jsonb
);

alter table public.mahjong_sessions add column if not exists rate_hour_1 integer not null default 60000;
alter table public.mahjong_sessions add column if not exists rate_hour_2 integer not null default 40000;
alter table public.mahjong_sessions add column if not exists rate_hour_3plus integer not null default 30000;
alter table public.mahjong_sessions add column if not exists food_items jsonb not null default '[]'::jsonb;

create unique index if not exists one_active_mahjong_session_per_table
  on public.mahjong_sessions(table_id) where status = 'active';

alter table public.mahjong_tables enable row level security;
alter table public.mahjong_sessions enable row level security;

drop policy if exists "authenticated users can read mahjong tables" on public.mahjong_tables;
create policy "authenticated users can read mahjong tables" on public.mahjong_tables
  for select to authenticated using (true);
drop policy if exists "authenticated users can read mahjong sessions" on public.mahjong_sessions;
drop policy if exists "staff can read shared mahjong sessions" on public.mahjong_sessions;
create policy "staff can read shared mahjong sessions" on public.mahjong_sessions
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid())
    and (
      status = 'active'
      or created_by = auth.uid()
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
    )
  );
drop policy if exists "cashiers can start own mahjong sessions" on public.mahjong_sessions;
create policy "cashiers can start own mahjong sessions" on public.mahjong_sessions
  for insert to authenticated with check (auth.uid() = created_by);
drop policy if exists "cashiers can finish own mahjong sessions" on public.mahjong_sessions;
drop policy if exists "staff can update shared mahjong sessions" on public.mahjong_sessions;
create policy "staff can update shared mahjong sessions" on public.mahjong_sessions
  for update to authenticated using (status = 'active' and exists (select 1 from public.profiles p where p.id = auth.uid()))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));

grant select on public.mahjong_tables, public.mahjong_sessions to authenticated;
grant insert, update on public.mahjong_sessions to authenticated;

insert into public.mahjong_tables(table_number, name, rate_hour_1, rate_hour_2, rate_hour_3plus)
select n, 'Meja Mahjong ' || lpad(n::text, 2, '0'),
       case when n between 7 and 10 then 80000 else 60000 end,
       case when n between 7 and 10 then 65000 else 40000 end,
       case when n between 7 and 10 then 50000 else 30000 end
from generate_series(1, 10) n
on conflict (table_number) do update set
  name = excluded.name,
  rate_hour_1 = excluded.rate_hour_1,
  rate_hour_2 = excluded.rate_hour_2,
  rate_hour_3plus = excluded.rate_hour_3plus;

create or replace function public.finish_mahjong_session(
  p_session_id uuid,
  p_payment_method text,
  p_food_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.mahjong_sessions%rowtype;
  v_food_items jsonb;
  v_table_number integer;
  v_ended_at timestamptz := now();
  v_minutes integer;
  v_billed_hours integer;
  v_rental_amount integer;
  v_food_subtotal integer;
  v_food_tax integer;
  v_total integer;
  v_order_id uuid;
  v_order_number bigint;
  v_items jsonb;
begin
  if auth.uid() is null then raise exception 'Login is required'; end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'qris', 'debit') then raise exception 'Invalid payment method'; end if;

  select * into v_session
  from public.mahjong_sessions
  where id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Active Mahjong session was not found'; end if;
  v_food_items := coalesce(p_food_items, v_session.food_items, '[]'::jsonb);

  select table_number into v_table_number from public.mahjong_tables where id = v_session.table_id;
  v_minutes := greatest(0, ceil(extract(epoch from (v_ended_at - v_session.started_at)) / 60.0)::integer);
  v_billed_hours := greatest(1, ceil(greatest(0, v_minutes - 15) / 60.0)::integer);
  v_rental_amount := v_session.rate_hour_1
    + case when v_billed_hours >= 2 then v_session.rate_hour_2 else 0 end
    + greatest(0, v_billed_hours - 2) * v_session.rate_hour_3plus;
  v_food_subtotal := coalesce((
    select sum((item->>'unit_price')::integer * (item->>'quantity')::integer)
    from jsonb_array_elements(v_food_items) as food_rows(item)
  ), 0);
  v_food_tax := round(v_food_subtotal * 0.1)::integer;
  v_total := v_rental_amount + v_food_subtotal + v_food_tax;

  select coalesce(jsonb_agg(item), '[]'::jsonb) into v_items
  from (
    select jsonb_build_object(
      'product_id', null, 'product_name', 'Sewa Mahjong Meja ' || lpad(v_table_number::text, 2, '0'),
      'unit_price', round(v_rental_amount::numeric / v_billed_hours)::integer, 'quantity', v_billed_hours, 'subtotal', v_rental_amount
    ) as item
    union all
    select jsonb_build_object(
      'product_id', food->>'product_id', 'product_name', food->>'product_name',
      'unit_price', (food->>'unit_price')::integer, 'quantity', (food->>'quantity')::integer,
      'subtotal', (food->>'unit_price')::integer * (food->>'quantity')::integer
    )
    from jsonb_array_elements(v_food_items) as food_rows(food)
  ) line_items;

  insert into public.orders(order_type, table_number, status, payment_method, subtotal, tax, total, items, notes, paid_at, created_by)
  values ('dine_in', v_table_number, 'paid', p_payment_method, v_rental_amount + v_food_subtotal, v_food_tax,
    v_total, v_items, 'Tagihan gabungan sewa Mahjong dan resto', v_ended_at, auth.uid())
  returning id, order_number into v_order_id, v_order_number;

  insert into public.order_items(order_id, product_id, product_name, unit_price, quantity, subtotal)
  values (v_order_id, null, 'Sewa Mahjong Meja ' || lpad(v_table_number::text, 2, '0'), round(v_rental_amount::numeric / v_billed_hours)::integer, v_billed_hours, v_rental_amount);

  insert into public.order_items(order_id, product_id, product_name, unit_price, quantity, subtotal)
  select v_order_id, nullif(food->>'product_id', '')::uuid, food->>'product_name',
    (food->>'unit_price')::integer, (food->>'quantity')::integer,
    (food->>'unit_price')::integer * (food->>'quantity')::integer
  from jsonb_array_elements(v_food_items) as food_rows(food);

  update public.mahjong_sessions
  set status = 'completed', ended_at = v_ended_at, total_amount = v_rental_amount, food_items = v_food_items
  where id = v_session.id;

  return jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_number, 'total', v_total,
    'rental_amount', v_rental_amount, 'billed_hours', v_billed_hours, 'food_subtotal', v_food_subtotal, 'food_tax', v_food_tax
  );
end;
$$;

revoke all on function public.finish_mahjong_session(uuid, text, jsonb) from public;
grant execute on function public.finish_mahjong_session(uuid, text, jsonb) to authenticated;
