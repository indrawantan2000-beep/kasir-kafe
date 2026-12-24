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
