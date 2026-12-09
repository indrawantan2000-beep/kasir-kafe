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
  notes text
);

alter table public.mahjong_sessions add column if not exists rate_hour_1 integer not null default 60000;
alter table public.mahjong_sessions add column if not exists rate_hour_2 integer not null default 40000;
alter table public.mahjong_sessions add column if not exists rate_hour_3plus integer not null default 30000;

create unique index if not exists one_active_mahjong_session_per_table
  on public.mahjong_sessions(table_id) where status = 'active';

alter table public.mahjong_tables enable row level security;
alter table public.mahjong_sessions enable row level security;

drop policy if exists "authenticated users can read mahjong tables" on public.mahjong_tables;
create policy "authenticated users can read mahjong tables" on public.mahjong_tables
  for select to authenticated using (true);
drop policy if exists "authenticated users can read mahjong sessions" on public.mahjong_sessions;
create policy "authenticated users can read mahjong sessions" on public.mahjong_sessions
  for select to authenticated using (true);
drop policy if exists "cashiers can start own mahjong sessions" on public.mahjong_sessions;
create policy "cashiers can start own mahjong sessions" on public.mahjong_sessions
  for insert to authenticated with check (auth.uid() = created_by);
drop policy if exists "cashiers can finish own mahjong sessions" on public.mahjong_sessions;
create policy "cashiers can finish own mahjong sessions" on public.mahjong_sessions
  for update to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);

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
