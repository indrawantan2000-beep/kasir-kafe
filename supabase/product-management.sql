-- Product catalog management and public menu image storage.
-- Product deactivation keeps its catalog row and history; permanent deletion is in product-delete.sql.

grant insert, update on public.products to authenticated;

drop policy if exists "authenticated users can create products" on public.products;
create policy "authenticated users can create products" on public.products
  for insert to authenticated with check (true);

drop policy if exists "authenticated users can update products" on public.products;
create policy "authenticated users can update products" on public.products
  for update to authenticated using (true) with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "authenticated users can upload product images" on storage.objects;
create policy "authenticated users can upload product images" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images');

drop policy if exists "authenticated users can update product images" on storage.objects;
create policy "authenticated users can update product images" on storage.objects
  for update to authenticated using (bucket_id = 'product-images')
  with check (bucket_id = 'product-images');

drop policy if exists "authenticated users can delete product images" on storage.objects;
create policy "authenticated users can delete product images" on storage.objects
  for delete to authenticated using (bucket_id = 'product-images');
