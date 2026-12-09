-- Admins can inspect all sales for any dashboard range.
-- Employees can inspect cafe-wide orders and Mahjong sessions for today only
-- (Asia/Bangkok), which matches the application's date controls and POS locale.

drop policy if exists "admins and order owners can read orders" on public.orders;
create policy "admins and employees read allowed dashboard orders" on public.orders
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
create policy "admins and employees read allowed dashboard items" on public.order_items
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    ) or exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
        and o.created_at < ((date_trunc('day', now() at time zone 'Asia/Bangkok') + interval '1 day') at time zone 'Asia/Bangkok')
    )
  );

drop policy if exists "staff can read shared mahjong sessions" on public.mahjong_sessions;
create policy "staff can read shared mahjong sessions" on public.mahjong_sessions
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid())
    and (
      status = 'active'
      or created_by = auth.uid()
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
      or (
        status = 'completed'
        and ended_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
        and ended_at < ((date_trunc('day', now() at time zone 'Asia/Bangkok') + interval '1 day') at time zone 'Asia/Bangkok')
      )
    )
  );
