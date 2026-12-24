-- Allow admins to add Mahjong tables from the app.
drop policy if exists "admins can insert mahjong tables" on public.mahjong_tables;
create policy "admins can insert mahjong tables" on public.mahjong_tables
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('owner', 'manager')
    )
  );

grant insert on public.mahjong_tables to authenticated;

drop policy if exists "admins can delete unused mahjong tables" on public.mahjong_tables;
create policy "admins can delete unused mahjong tables" on public.mahjong_tables
  for delete to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
    and not exists (
      select 1 from public.mahjong_sessions s
      where s.table_id = mahjong_tables.id and s.status = 'active'
    )
  );

grant delete on public.mahjong_tables to authenticated;
