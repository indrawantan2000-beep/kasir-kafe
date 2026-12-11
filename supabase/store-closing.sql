-- End-of-day reconciliation for cash, QRIS, and card payments.

create table if not exists public.store_closings (
  id uuid primary key default gen_random_uuid(),
  business_date date not null unique,
  expected_cash integer not null check (expected_cash >= 0),
  expected_qris integer not null check (expected_qris >= 0),
  expected_debit integer not null check (expected_debit >= 0),
  expected_total integer not null check (expected_total >= 0),
  actual_cash integer not null check (actual_cash >= 0),
  actual_qris integer not null check (actual_qris >= 0),
  actual_debit integer not null check (actual_debit >= 0),
  actual_total integer not null check (actual_total >= 0),
  difference integer not null,
  notes text,
  closed_by uuid not null references public.profiles(id),
  closed_at timestamptz not null default now()
);

alter table public.store_closings enable row level security;
revoke all on public.store_closings from anon, authenticated;
grant select on public.store_closings to authenticated;
drop policy if exists "staff can view daily store closings" on public.store_closings;
create policy "staff can view daily store closings" on public.store_closings
  for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role in ('owner','manager') or public.store_closings.business_date = ((now() at time zone 'Asia/Jakarta') - interval '6 hours')::date)
  ));

create or replace function public.get_store_day_summary(p_business_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := ((now() at time zone 'Asia/Jakarta') - interval '6 hours')::date;
  v_start timestamptz;
  v_end timestamptz;
  v_cash integer := 0;
  v_qris integer := 0;
  v_debit integer := 0;
  v_total integer := 0;
  v_active_sessions integer := 0;
  v_closing public.store_closings%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'A cashier profile is required';
  end if;
  if p_business_date is null then raise exception 'Tanggal tutup toko tidak valid'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
     and p_business_date <> v_today then
    raise exception 'Karyawan hanya dapat melihat ringkasan hari ini';
  end if;

  v_start := (p_business_date::timestamp + interval '6 hours') at time zone 'Asia/Jakarta';
  v_end := ((p_business_date + 1)::timestamp + interval '6 hours') at time zone 'Asia/Jakarta';
  select coalesce(sum(total) filter (where payment_method = 'cash'), 0)::integer,
         coalesce(sum(total) filter (where payment_method = 'qris'), 0)::integer,
         coalesce(sum(total) filter (where payment_method = 'debit'), 0)::integer,
         coalesce(sum(total), 0)::integer
    into v_cash, v_qris, v_debit, v_total
  from public.orders
  where status = 'paid' and created_at >= v_start and created_at < v_end;

  select count(*)::integer into v_active_sessions
  from public.mahjong_sessions where status = 'active';

  select * into v_closing from public.store_closings where business_date = p_business_date;
  return jsonb_build_object(
    'business_date', p_business_date,
    'expected_cash', v_cash,
    'expected_qris', v_qris,
    'expected_debit', v_debit,
    'expected_total', v_total,
    'active_sessions', v_active_sessions,
    'closing', case when found then to_jsonb(v_closing) else null end
  );
end;
$$;

create or replace function public.close_store_day(
  p_business_date date,
  p_actual_cash integer,
  p_actual_qris integer,
  p_actual_debit integer,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := ((now() at time zone 'Asia/Jakarta') - interval '6 hours')::date;
  v_start timestamptz;
  v_end timestamptz;
  v_expected_cash integer := 0;
  v_expected_qris integer := 0;
  v_expected_debit integer := 0;
  v_expected_total integer := 0;
  v_actual_total integer;
  v_difference integer;
  v_active_sessions integer;
  v_closing public.store_closings%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'A cashier profile is required';
  end if;
  if p_business_date is distinct from v_today then raise exception 'Toko hanya dapat ditutup untuk hari ini'; end if;
  if p_actual_cash is null or p_actual_qris is null or p_actual_debit is null
     or p_actual_cash < 0 or p_actual_qris < 0 or p_actual_debit < 0 then
    raise exception 'Nilai aktual harus nol atau lebih';
  end if;

  -- Serialize closing against new orders and newly started Mahjong sessions.
  perform pg_advisory_xact_lock(hashtext('store-day:' || p_business_date::text));
  if exists (select 1 from public.store_closings where business_date = p_business_date) then
    raise exception 'Toko sudah ditutup untuk hari ini';
  end if;
  select count(*)::integer into v_active_sessions
  from public.mahjong_sessions where status = 'active';
  if v_active_sessions > 0 then raise exception 'Selesaikan semua sesi Mahjong sebelum tutup toko'; end if;

  v_start := (p_business_date::timestamp + interval '6 hours') at time zone 'Asia/Jakarta';
  v_end := ((p_business_date + 1)::timestamp + interval '6 hours') at time zone 'Asia/Jakarta';
  select coalesce(sum(total) filter (where payment_method = 'cash'), 0)::integer,
         coalesce(sum(total) filter (where payment_method = 'qris'), 0)::integer,
         coalesce(sum(total) filter (where payment_method = 'debit'), 0)::integer,
         coalesce(sum(total), 0)::integer
    into v_expected_cash, v_expected_qris, v_expected_debit, v_expected_total
  from public.orders
  where status = 'paid' and created_at >= v_start and created_at < v_end;

  v_actual_total := p_actual_cash + p_actual_qris + p_actual_debit;
  v_difference := v_actual_total - v_expected_total;
  insert into public.store_closings (
    business_date, expected_cash, expected_qris, expected_debit, expected_total,
    actual_cash, actual_qris, actual_debit, actual_total, difference, notes, closed_by
  ) values (
    p_business_date, v_expected_cash, v_expected_qris, v_expected_debit, v_expected_total,
    p_actual_cash, p_actual_qris, p_actual_debit, v_actual_total, v_difference,
    nullif(btrim(p_notes), ''), auth.uid()
  ) returning * into v_closing;

  return to_jsonb(v_closing);
end;
$$;

create or replace function public.guard_store_is_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := ((now() at time zone 'Asia/Jakarta') - interval '6 hours')::date;
begin
  if tg_table_name = 'mahjong_sessions' and new.status <> 'active' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('store-day:' || v_today::text));
  if exists (select 1 from public.store_closings c where c.business_date = v_today) then
    raise exception 'Toko sudah ditutup untuk hari ini';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_orders_when_store_closed on public.orders;
create trigger guard_orders_when_store_closed
  before insert on public.orders
  for each row execute function public.guard_store_is_open();

drop trigger if exists guard_mahjong_sessions_when_store_closed on public.mahjong_sessions;
create trigger guard_mahjong_sessions_when_store_closed
  before insert on public.mahjong_sessions
  for each row execute function public.guard_store_is_open();

revoke all on function public.get_store_day_summary(date) from public;
revoke all on function public.close_store_day(date, integer, integer, integer, text) from public;
revoke all on function public.guard_store_is_open() from public;
grant execute on function public.get_store_day_summary(date) to authenticated;
grant execute on function public.close_store_day(date, integer, integer, integer, text) to authenticated;
