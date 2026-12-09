-- Admin/employee roles and row-level access for the cafe POS.
-- Existing owner/manager profiles are admins; cashier profiles are employees.

alter table public.orders
  add column if not exists created_by uuid references auth.users(id);

-- Keep current records visible to admins; legacy rows without created_by are
-- intentionally admin-only.
drop policy if exists "authenticated users can read orders" on public.orders;
create policy "admins and order owners can read orders" on public.orders
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    ) or created_by = auth.uid()
  );

drop policy if exists "authenticated users can create orders" on public.orders;
create policy "admins and cashiers can create own orders" on public.orders
  for insert to authenticated with check (
    created_by = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager','cashier'))
  );

drop policy if exists "authenticated users can read order items" on public.order_items;
create policy "admins and owners can read order items" on public.order_items
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    ) or exists (
      select 1 from public.orders o where o.id = order_id and o.created_by = auth.uid()
    )
  );

drop policy if exists "authenticated users can create order items" on public.order_items;
create policy "admins and owners can create order items" on public.order_items
  for insert to authenticated with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    ) or exists (
      select 1 from public.orders o where o.id = order_id and o.created_by = auth.uid()
    )
  );

-- Employees can view active menu items; catalog changes belong to admins.
drop policy if exists "authenticated users can read products" on public.products;
create policy "authenticated users can read products" on public.products
  for select to authenticated using (
    is_available or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner','manager')
    )
  );

drop policy if exists "authenticated users can create products" on public.products;
create policy "admins can create products" on public.products
  for insert to authenticated with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
  );
drop policy if exists "authenticated users can update products" on public.products;
create policy "admins can update products" on public.products
  for update to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
  ) with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
  );

-- Product photos are also admin-managed.
drop policy if exists "authenticated users can upload product images" on storage.objects;
create policy "admins can upload product images" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'product-images' and exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager')
    )
  );
drop policy if exists "authenticated users can update product images" on storage.objects;
create policy "admins can update product images" on storage.objects
  for update to authenticated using (
    bucket_id = 'product-images' and exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager')
    )
  ) with check (
    bucket_id = 'product-images' and exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager')
    )
  );
drop policy if exists "authenticated users can delete product images" on storage.objects;
create policy "admins can delete product images" on storage.objects
  for delete to authenticated using (
    bucket_id = 'product-images' and exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager')
    )
  );

grant select on public.profiles to authenticated;
grant select on public.products, public.categories, public.cafe_tables,
  public.mahjong_tables, public.mahjong_sessions to authenticated;
grant insert on public.orders, public.order_items to authenticated;
grant update on public.mahjong_sessions to authenticated;

-- Mahjong is a shared cashier workspace: all provisioned staff see the same
-- active tables and may update/close an active session.
drop policy if exists "authenticated users can read mahjong sessions" on public.mahjong_sessions;
drop policy if exists "admins and owners can read mahjong sessions" on public.mahjong_sessions;
create policy "staff can read shared mahjong sessions" on public.mahjong_sessions
  for select to authenticated using (
    exists (select 1 from public.profiles p where p.id = auth.uid())
    and (
      status = 'active'
      or created_by = auth.uid()
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','manager'))
    )
  );

drop policy if exists "cashiers can finish own mahjong sessions" on public.mahjong_sessions;
create policy "staff can update shared mahjong sessions" on public.mahjong_sessions
  for update to authenticated
  using (status = 'active' and exists (select 1 from public.profiles p where p.id = auth.uid()))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));

drop policy if exists "users can read own profile" on public.profiles;
create policy "users can read own profile" on public.profiles
  for select to authenticated using (auth.uid() = id);

-- Remove profile write paths from browser sessions; the Edge Function uses
-- its server-only service key after checking the caller's role.
revoke insert, update, delete on public.profiles from authenticated;

