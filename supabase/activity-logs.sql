-- Audit trail for important cafe operations. Run once in Supabase SQL Editor.
create table if not exists public.activity_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_name text not null,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_created_at_idx on public.activity_logs (created_at desc);
create index if not exists activity_logs_table_name_idx on public.activity_logs (table_name, created_at desc);

alter table public.activity_logs enable row level security;
revoke all on public.activity_logs from anon, authenticated;
grant select on public.activity_logs to authenticated;
drop policy if exists "admins can read activity logs" on public.activity_logs;
create policy "admins can read activity logs" on public.activity_logs
  for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('owner', 'manager')
  ));

create or replace function public.capture_activity_log()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_details jsonb := '{}'::jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_actor_role text;
  v_record_id text;
  v_summary text;
  v_label text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;

  select nullif(p.full_name, ''), p.role
    into v_actor_name, v_actor_role
  from public.profiles p
  where p.id = v_actor_id;

  v_actor_name := coalesce(v_actor_name, nullif(auth.jwt() ->> 'email', ''), 'Sistem/API');
  v_record_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  v_label := case tg_table_name
    when 'products' then coalesce(v_new ->> 'name', v_old ->> 'name', 'menu')
    when 'orders' then coalesce(v_new ->> 'order_number', v_old ->> 'order_number', v_record_id, 'transaksi')
    when 'mahjong_tables' then coalesce(v_new ->> 'name', v_old ->> 'name', 'meja Mahjong')
    when 'mahjong_sessions' then 'sesi Mahjong ' || coalesce(v_record_id, '')
    when 'store_closings' then coalesce(v_new ->> 'business_date', v_old ->> 'business_date', 'toko')
    when 'profiles' then coalesce(v_new ->> 'full_name', v_old ->> 'full_name', v_record_id, 'akun staf')
    else tg_table_name
  end;

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(changed.key, jsonb_build_object('old', changed.old_value, 'new', changed.new_value)), '{}'::jsonb)
      into v_changes
    from (
      select coalesce(before_row.key, after_row.key) as key, before_row.value as old_value, after_row.value as new_value
      from jsonb_each(v_old) before_row
      full join jsonb_each(v_new) after_row using (key)
      where before_row.value is distinct from after_row.value
        and coalesce(before_row.key, after_row.key) not in ('id', 'created_at', 'updated_at')
    ) changed;
    v_details := jsonb_build_object('before', v_old - array['id', 'created_at', 'updated_at'], 'after', v_new - array['id', 'created_at', 'updated_at'], 'changes', v_changes);
  elsif tg_op = 'INSERT' then
    v_details := jsonb_build_object('after', v_new - array['id', 'created_at', 'updated_at']);
  else
    v_details := jsonb_build_object('before', v_old - array['id', 'created_at', 'updated_at']);
  end if;

  if tg_table_name = 'products' and tg_op = 'UPDATE' and v_old -> 'stock' is distinct from v_new -> 'stock' then
    v_summary := format('Stok %s diubah: %s menjadi %s', v_label, coalesce(v_old ->> 'stock', '—'), coalesce(v_new ->> 'stock', '—'));
  elsif tg_table_name = 'products' then
    v_summary := case tg_op when 'INSERT' then format('Menu %s ditambahkan', v_label) when 'UPDATE' then format('Menu %s diperbarui', v_label) else format('Menu %s dihapus', v_label) end;
  elsif tg_table_name = 'orders' then
    v_summary := case tg_op when 'INSERT' then format('Transaksi #%s dibuat', v_label) when 'UPDATE' then format('Transaksi #%s diperbarui', v_label) else format('Transaksi #%s dihapus', v_label) end;
  elsif tg_table_name = 'mahjong_tables' then
    v_summary := case tg_op when 'INSERT' then format('Data %s ditambahkan', v_label) when 'UPDATE' then format('Tarif / data %s diperbarui', v_label) else format('Data %s dihapus', v_label) end;
  elsif tg_table_name = 'mahjong_sessions' then
    v_summary := case tg_op when 'INSERT' then format('%s dimulai', v_label) when 'UPDATE' then format('%s diperbarui / diselesaikan', v_label) else format('%s dihapus', v_label) end;
  elsif tg_table_name = 'store_closings' then
    v_summary := case tg_op when 'INSERT' then format('Toko ditutup untuk %s', v_label) when 'UPDATE' then format('Data tutup toko %s diperbarui', v_label) else format('Data tutup toko %s dihapus', v_label) end;
  elsif tg_table_name = 'profiles' then
    v_summary := case tg_op when 'INSERT' then format('Akun staf %s dibuat', v_label) when 'UPDATE' then format('Akun staf %s diperbarui', v_label) else format('Akun staf %s dihapus', v_label) end;
  else
    v_summary := format('%s pada %s', tg_op, tg_table_name);
  end if;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, table_name, record_id, summary, details)
  values (v_actor_id, v_actor_name, v_actor_role, tg_op, tg_table_name, v_record_id, v_summary, v_details);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.capture_activity_log() from public, anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['products', 'orders', 'mahjong_tables', 'mahjong_sessions', 'store_closings'] loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('drop trigger if exists audit_activity_log on public.%I', v_table);
      execute format('create trigger audit_activity_log after insert or update or delete on public.%I for each row execute function public.capture_activity_log()', v_table);
    end if;
  end loop;
end;
$$;
