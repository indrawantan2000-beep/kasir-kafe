-- Allow Admins to permanently delete products.
-- order_items.product_id uses ON DELETE SET NULL, so transaction history remains intact.

grant delete on public.products to authenticated;

drop policy if exists "admins can delete products" on public.products;
create policy "admins can delete products" on public.products
  for delete to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('owner', 'manager')
    )
  );
