begin;

create or replace function public.archive_mahjong_table(p_table_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role in ('owner', 'manager')
  ) then
    raise exception 'Hanya Admin yang bisa menghapus meja.' using errcode = '42501';
  end if;

  perform 1 from public.mahjong_tables where id = p_table_id for update;
  if not found then raise exception 'Meja tidak ditemukan.'; end if;
  if exists (
    select 1 from public.mahjong_sessions where table_id = p_table_id and status = 'active'
  ) then
    raise exception 'Meja yang sedang disewa tidak bisa dihapus.';
  end if;
  update public.mahjong_tables set is_active = false where id = p_table_id;
end;
$$;

revoke all on function public.archive_mahjong_table(uuid) from public;
grant execute on function public.archive_mahjong_table(uuid) to authenticated;

create or replace function public.guard_active_mahjong_table()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' then
    perform 1 from public.mahjong_tables
      where id = new.table_id and is_active for share;
    if not found then raise exception 'Meja ini sudah tidak aktif.'; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_active_mahjong_table on public.mahjong_sessions;
create trigger guard_active_mahjong_table
before insert or update of table_id, status on public.mahjong_sessions
for each row execute function public.guard_active_mahjong_table();

commit;
