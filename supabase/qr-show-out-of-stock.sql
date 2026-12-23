-- Show every active menu item in the table QR menu, including items with zero stock.
create or replace function public.qr_public_menu(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table_number integer;
  v_products jsonb;
begin
  if p_token is null or length(p_token) < 40 then
    raise exception 'QR meja tidak valid.' using errcode = '22023';
  end if;

  select t.table_number into v_table_number
  from public.table_qr_tokens t
  join public.cafe_tables ct on ct.table_number = t.table_number and ct.is_active
  where t.token_value = p_token;
  if v_table_number is null then
    raise exception 'QR meja tidak valid atau sudah diganti.' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'price', p.price,
    'stock', p.stock,
    'image_url', p.image_url,
    'category', coalesce(c.name, 'Lainnya')
  ) order by c.sort_order, p.name), '[]'::jsonb)
  into v_products
  from public.products p
  left join public.categories c on c.id = p.category_id
  where p.is_available;

  return jsonb_build_object('table_number', v_table_number, 'products', v_products);
end;
$$;
