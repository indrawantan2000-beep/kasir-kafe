begin;

-- Retain historic QR requests and enforce Mahjong table references for new rows.
alter table public.table_qr_tokens drop constraint if exists table_qr_tokens_table_number_fkey;
alter table public.qr_order_requests drop constraint if exists qr_order_requests_table_number_fkey;
alter table public.table_qr_tokens add constraint table_qr_tokens_table_number_fkey
  foreign key (table_number) references public.mahjong_tables(table_number) on delete cascade not valid;
alter table public.qr_order_requests add constraint qr_order_requests_table_number_fkey
  foreign key (table_number) references public.mahjong_tables(table_number) not valid;
 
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
  v_table_name text;
begin
  if p_token is null or length(p_token) < 40 then
    raise exception 'QR meja tidak valid.' using errcode = '22023';
  end if;

  select t.table_number, ct.name into v_table_number, v_table_name
  from public.table_qr_tokens t
  join public.mahjong_tables ct on ct.table_number = t.table_number and ct.is_active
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

  return jsonb_build_object('table_number', v_table_number, 'table_name', v_table_name, 'products', v_products);
end;
$$;

create or replace function public.qr_submit_order(p_token text, p_items jsonb, p_notes text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table_number integer;
  v_item record;
  v_product public.products%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_subtotal integer := 0;
  v_tax integer := 0;
  v_id uuid;
begin
  if p_token is null or length(p_token) < 40 then
    raise exception 'QR meja tidak valid.' using errcode = '22023';
  end if;
  select t.table_number into v_table_number
  from public.table_qr_tokens t
  join public.mahjong_tables ct on ct.table_number = t.table_number and ct.is_active
  where t.token_value = p_token;
  if v_table_number is null then raise exception 'QR meja tidak valid atau sudah diganti.' using errcode = 'P0002'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 40 then
    raise exception 'Pilih 1 sampai 40 item menu.' using errcode = '22023';
  end if;

  for v_item in
    select (line.value->>'product_id')::uuid as product_id,
      sum((line.value->>'quantity')::integer)::integer as quantity,
      left(coalesce(max(line.value->>'notes'), ''), 500) as notes
    from jsonb_array_elements(p_items) as line(value)
    group by (line.value->>'product_id')::uuid
    order by (line.value->>'product_id')::uuid
  loop
    if v_item.quantity < 1 or v_item.quantity > 40 then raise exception 'Jumlah menu tidak valid.' using errcode = '22023'; end if;
    select * into v_product from public.products where id = v_item.product_id and is_available and stock >= v_item.quantity;
    if not found then raise exception 'Ada menu yang habis atau stoknya tidak cukup. Muat ulang menu.' using errcode = 'P0002'; end if;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'product_name', v_product.name,
      'unit_price', v_product.price, 'quantity', v_item.quantity,
      'subtotal', v_product.price * v_item.quantity, 'notes', v_item.notes
    ));
  end loop;
  v_tax := round(v_subtotal * 0.1)::integer;

  insert into public.qr_order_requests(table_number, items, subtotal, tax, total, notes)
  values (v_table_number, v_items, v_subtotal, v_tax, v_subtotal + v_tax, left(coalesce(p_notes, ''), 500))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'table_number', v_table_number, 'subtotal', v_subtotal, 'tax', v_tax, 'total', v_subtotal + v_tax);
end;
$$;

create or replace function public.qr_rotate_table_token(p_table_number integer, p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager') then
    raise exception 'Hanya Admin yang dapat mengelola QR meja.' using errcode = '42501';
  end if;
  if p_token is null or length(p_token) < 40 then raise exception 'Token QR tidak valid.' using errcode = '22023'; end if;
  if not exists (select 1 from public.mahjong_tables where table_number = p_table_number and is_active) then
    raise exception 'Meja aktif tidak ditemukan.' using errcode = 'P0002';
  end if;
  insert into public.table_qr_tokens(table_number, token_value, updated_at, updated_by)
  values (p_table_number, p_token, now(), auth.uid())
  on conflict (table_number) do update
    set token_value = excluded.token_value, updated_at = now(), updated_by = auth.uid();
end;
$$;

create or replace function public.qr_list_table_tokens()
returns table (table_number integer, token_value text)
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager') then
    raise exception 'Hanya Admin yang dapat melihat QR meja.' using errcode = '42501';
  end if;
  return query select t.table_number, t.token_value from public.table_qr_tokens t
    join public.mahjong_tables ct on ct.table_number = t.table_number and ct.is_active
    order by t.table_number;
end;
$$;

commit;
