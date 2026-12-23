-- Public table QR ordering with cashier approval.
-- Guest access is token-scoped through RPCs only; base tables remain private.

create table if not exists public.table_qr_tokens (
  table_number integer primary key references public.cafe_tables(table_number) on delete cascade,
  token_value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.qr_order_requests (
  id uuid primary key default gen_random_uuid(),
  table_number integer not null references public.cafe_tables(table_number),
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected')),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  subtotal integer not null check (subtotal >= 0),
  tax integer not null check (tax >= 0),
  total integer not null check (total >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  responded_by uuid references auth.users(id),
  order_id uuid references public.orders(id)
);

create index if not exists qr_order_requests_pending_created_idx
  on public.qr_order_requests(created_at desc) where status = 'pending';

alter table public.table_qr_tokens enable row level security;
alter table public.qr_order_requests enable row level security;
revoke all on public.table_qr_tokens from anon, authenticated;
revoke all on public.qr_order_requests from anon, authenticated;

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
  if v_table_number is null then raise exception 'QR meja tidak valid atau sudah diganti.' using errcode = 'P0002'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'price', p.price, 'stock', p.stock,
    'image_url', p.image_url, 'category', coalesce(c.name, 'Lainnya')
  ) order by c.sort_order, p.name), '[]'::jsonb)
  into v_products
  from public.products p
  left join public.categories c on c.id = p.category_id
  where p.is_available and p.stock > 0;

  return jsonb_build_object('table_number', v_table_number, 'products', v_products);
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
  join public.cafe_tables ct on ct.table_number = t.table_number and ct.is_active
  where t.token_value = p_token;
  if v_table_number is null then raise exception 'QR meja tidak valid atau sudah diganti.' using errcode = 'P0002'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 40 then
    raise exception 'Pilih 1 sampai 40 item menu.' using errcode = '22023';
  end if;

  for v_item in
    select (line.value->>'product_id')::uuid as product_id,
      sum((line.value->>'quantity')::integer)::integer as quantity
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
      'subtotal', v_product.price * v_item.quantity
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
  if not exists (select 1 from public.cafe_tables where table_number = p_table_number and is_active) then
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
    join public.cafe_tables ct on ct.table_number = t.table_number and ct.is_active
    order by t.table_number;
end;
$$;

create or replace function public.qr_list_pending_orders()
returns table (
  request_id uuid, table_number integer, items jsonb, subtotal integer,
  tax integer, total integer, notes text, created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses antrean pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  return query select r.id, r.table_number, r.items, r.subtotal, r.tax, r.total, r.notes, r.created_at
    from public.qr_order_requests r where r.status = 'pending' order by r.created_at;
end;
$$;

create or replace function public.qr_list_cashier_orders()
returns table (
  request_id uuid, table_number integer, items jsonb, subtotal integer,
  tax integer, total integer, notes text, created_at timestamptz,
  status text, order_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses antrean pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  return query select r.id, r.table_number, r.items, r.subtotal, r.tax, r.total,
      r.notes, r.created_at, r.status, r.order_id
    from public.qr_order_requests r where r.status in ('pending', 'approved')
    order by r.created_at;
end;
$$;

create or replace function public.qr_approve_order(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_request public.qr_order_requests%rowtype;
  v_item record;
  v_order_id uuid;
  v_order_number bigint;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses persetujuan pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  select * into v_request from public.qr_order_requests where id = p_request_id and status = 'pending' for update;
  if not found then raise exception 'Pesanan QR sudah diproses atau tidak ditemukan.' using errcode = 'P0002'; end if;

  for v_item in
    select (line.value->>'product_id')::uuid as product_id,
      sum((line.value->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(v_request.items) as line(value)
    group by (line.value->>'product_id')::uuid
    order by (line.value->>'product_id')::uuid
  loop
    update public.products set stock = stock - v_item.quantity
    where id = v_item.product_id and is_available and stock >= v_item.quantity;
    if not found then raise exception 'Stok menu berubah dan tidak cukup. Pesanan belum disetujui.' using errcode = 'P0001'; end if;
  end loop;

  insert into public.orders(order_type, table_number, status, subtotal, tax, total, items, notes, created_by)
  values ('dine_in', v_request.table_number, 'pending', v_request.subtotal, v_request.tax,
    v_request.total, v_request.items, nullif(v_request.notes, ''), auth.uid())
  returning id, order_number into v_order_id, v_order_number;

  insert into public.order_items(order_id, product_id, product_name, unit_price, quantity, subtotal)
  select v_order_id, (line.value->>'product_id')::uuid, line.value->>'product_name',
    (line.value->>'unit_price')::integer, (line.value->>'quantity')::integer,
    (line.value->>'subtotal')::integer
  from jsonb_array_elements(v_request.items) as line(value);

  update public.qr_order_requests set status = 'approved', responded_at = now(), responded_by = auth.uid(), order_id = v_order_id
  where id = v_request.id;
  return jsonb_build_object('order_id', v_order_id, 'order_number', v_order_number, 'table_number', v_request.table_number);
end;
$$;

create or replace function public.qr_reject_order(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses persetujuan pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  update public.qr_order_requests set status = 'rejected', responded_at = now(), responded_by = auth.uid()
    where id = p_request_id and status = 'pending';
  if not found then raise exception 'Pesanan QR sudah diproses atau tidak ditemukan.' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.qr_mark_paid(p_request_id uuid, p_payment_method text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_request public.qr_order_requests%rowtype;
  v_order_number bigint;
begin
  select p.role into v_role from public.profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'Akses pembayaran pesanan QR tidak diizinkan.' using errcode = '42501';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'qris', 'debit') then
    raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
  end if;
  select * into v_request from public.qr_order_requests where id = p_request_id and status = 'approved' for update;
  if not found or v_request.order_id is null then raise exception 'Pesanan QR belum disetujui atau sudah dibayar.' using errcode = 'P0002'; end if;
  update public.orders set status = 'paid', payment_method = p_payment_method, paid_at = now()
    where id = v_request.order_id and status = 'pending'
    returning order_number into v_order_number;
  if not found then raise exception 'Pesanan sudah dibayar atau tidak ditemukan.' using errcode = 'P0002'; end if;
  update public.qr_order_requests set status = 'paid', responded_at = now(), responded_by = auth.uid()
    where id = v_request.id;
  return jsonb_build_object('order_id', v_request.order_id, 'order_number', v_order_number,
    'table_number', v_request.table_number, 'subtotal', v_request.subtotal,
    'tax', v_request.tax, 'total', v_request.total, 'payment_method', p_payment_method,
    'items', v_request.items, 'created_at', now());
end;
$$;

revoke all on function public.qr_public_menu(text) from public;
revoke all on function public.qr_submit_order(text, jsonb, text) from public;
revoke all on function public.qr_rotate_table_token(integer, text) from public;
revoke all on function public.qr_list_table_tokens() from public;
revoke all on function public.qr_list_pending_orders() from public;
revoke all on function public.qr_list_cashier_orders() from public;
revoke all on function public.qr_approve_order(uuid) from public;
revoke all on function public.qr_reject_order(uuid) from public;
revoke all on function public.qr_mark_paid(uuid, text) from public;
grant usage on schema public to anon, authenticated;
grant execute on function public.qr_public_menu(text) to anon, authenticated;
grant execute on function public.qr_submit_order(text, jsonb, text) to anon, authenticated;
grant execute on function public.qr_rotate_table_token(integer, text) to authenticated;
grant execute on function public.qr_list_table_tokens() to authenticated;
grant execute on function public.qr_list_pending_orders() to authenticated;
grant execute on function public.qr_list_cashier_orders() to authenticated;
grant execute on function public.qr_approve_order(uuid) to authenticated;
grant execute on function public.qr_reject_order(uuid) to authenticated;
grant execute on function public.qr_mark_paid(uuid, text) to authenticated;
