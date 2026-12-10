-- Allow admins to update Mahjong hourly prices, while cashiers can only read them.
grant update (rate_hour_1, rate_hour_2, rate_hour_3plus)
  on public.mahjong_tables to authenticated;

drop policy if exists "admins can update mahjong table rates" on public.mahjong_tables;
create policy "admins can update mahjong table rates" on public.mahjong_tables
  for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'manager')
    )
  );
