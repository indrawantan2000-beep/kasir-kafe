-- Reserve food stock as soon as it is added to an active Mahjong session.
-- Removing or reducing an item returns its reserved stock.

alter table public.mahjong_sessions
  add column if not exists food_stock_reserved boolean not null default false;

-- Reserve items already in active carts once. The marker keeps this safe to rerun.
do $$
declare
  v_session record;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_stock integer;
begin
  for v_session in
    select id, food_items
    from public.mahjong_sessions
    where status = 'active' and food_stock_reserved = false
    order by id
    for update
  loop
    for v_item in
      select value
      from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb))
      order by value->>'product_id'
    loop
      v_product_id := nullif(v_item->>'product_id', '')::uuid;
      v_quantity := greatest(0, coalesce((v_item->>'quantity')::integer, 0));
      if v_product_id is not null and v_quantity > 0 then
        update public.products
          set stock = coalesce(stock, 0) - v_quantity
          where id = v_product_id and coalesce(stock, 0) >= v_quantity
          returning stock into v_stock;
        if not found then
          raise exception 'Stok belum cukup untuk menyimpan pesanan aktif Mahjong. Tambah stok yang tersedia lalu jalankan SQL ini kembali.';
        end if;
      end if;
    end loop;
    update public.mahjong_sessions set food_stock_reserved = true where id = v_session.id;
  end loop;
end;
$$;

create or replace function public.adjust_mahjong_food_stock(
  p_session_id uuid,
  p_product_id uuid,
  p_delta integer
)
returns jsonb
language plpgsql
-- SECURITY DEFINER is limited to this RPC: it validates an authenticated staff profile, locks one active session and one product, and changes only that product stock plus the session cart.
security definer
set search_path = ''
as $$
declare
  v_session public.mahjong_sessions%rowtype;
  v_product public.products%rowtype;
  v_item jsonb;
  v_food_items jsonb := '[]'::jsonb;
  v_current_qty integer := 0;
  v_new_qty integer := 0;
  v_stock integer := 0;
  v_delta_applied integer := 0;
  v_found boolean := false;
begin
  if auth.uid() is null then raise exception 'Login is required'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'A cashier profile is required';
  end if;
  if p_session_id is null or p_product_id is null or p_delta is null or p_delta = 0 then
    raise exception 'Invalid session, product, or quantity change';
  end if;

  select * into v_session
  from public.mahjong_sessions
  where id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Active Mahjong session was not found'; end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;
  if not found then raise exception 'Product was not found'; end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb))
  loop
    if v_item->>'product_id' = p_product_id::text then
      v_found := true;
      v_current_qty := greatest(0, coalesce((v_item->>'quantity')::integer, 0));
      exit;
    end if;
  end loop;

  if p_delta < 0 and not v_found then
    return jsonb_build_object('food_items', coalesce(v_session.food_items, '[]'::jsonb), 'stock', coalesce(v_product.stock, 0));
  end if;

  v_new_qty := greatest(0, v_current_qty + p_delta);
  v_delta_applied := v_new_qty - v_current_qty;

  if v_delta_applied > 0 then
    if not coalesce(v_product.is_available, false) then raise exception 'Product is unavailable'; end if;
    update public.products
      set stock = coalesce(stock, 0) - v_delta_applied
      where id = p_product_id and is_available = true and coalesce(stock, 0) >= v_delta_applied
      returning stock into v_stock;
    if not found then raise exception 'Stok tidak cukup'; end if;
  elsif v_delta_applied < 0 then
    update public.products
      set stock = coalesce(stock, 0) - v_delta_applied
      where id = p_product_id
      returning stock into v_stock;
  else
    v_stock := coalesce(v_product.stock, 0);
  end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb))
  loop
    if v_item->>'product_id' = p_product_id::text then
      if v_new_qty > 0 then
        v_food_items := v_food_items || jsonb_build_array(jsonb_set(v_item, '{quantity}', to_jsonb(v_new_qty), true));
      end if;
    else
      v_food_items := v_food_items || jsonb_build_array(v_item);
    end if;
  end loop;

  if not v_found and v_new_qty > 0 then
    v_food_items := v_food_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit_price', v_product.price,
      'quantity', v_new_qty
    ));
  end if;

  update public.mahjong_sessions
  set food_items = v_food_items, food_stock_reserved = true
  where id = v_session.id;

  return jsonb_build_object('food_items', v_food_items, 'stock', v_stock);
end;
$$;

revoke all on function public.adjust_mahjong_food_stock(uuid, uuid, integer) from public;
grant execute on function public.adjust_mahjong_food_stock(uuid, uuid, integer) to authenticated;
