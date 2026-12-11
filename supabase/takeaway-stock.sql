-- Reduce product stock atomically when a takeaway sale is saved.
-- If any item has insufficient stock, the order insert is rejected and no stock changes persist.

create or replace function public.decrement_takeaway_stock_from_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_product_name text;
  v_stock integer;
begin
  if new.order_type <> 'take_away' or new.status <> 'paid' then
    return new;
  end if;

  for v_item in
    select nullif(item.value->>'product_id', '')::uuid as product_id,
      sum((item.value->>'quantity')::integer)::integer as quantity
    from pg_catalog.jsonb_array_elements(coalesce(new.items, '[]'::jsonb)) as item(value)
    where nullif(item.value->>'product_id', '') is not null
    group by nullif(item.value->>'product_id', '')::uuid
    order by nullif(item.value->>'product_id', '')::uuid
  loop
    if v_item.quantity <= 0 then
      raise exception 'Jumlah produk takeaway harus lebih dari nol.';
    end if;

    update public.products as p
    set stock = p.stock - v_item.quantity
    where p.id = v_item.product_id
      and p.is_available = true
      and p.stock >= v_item.quantity
    returning p.stock into v_stock;

    if not found then
      select p.name, p.stock into v_product_name, v_stock
      from public.products as p
      where p.id = v_item.product_id;

      if v_product_name is null then
        raise exception 'Produk takeaway tidak ditemukan. Muat ulang menu lalu coba lagi.';
      end if;

      raise exception 'Stok % tidak cukup. Tersisa %, diminta %.',
        v_product_name, coalesce(v_stock, 0), v_item.quantity;
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function public.decrement_takeaway_stock_from_order() from public;
revoke all on function public.decrement_takeaway_stock_from_order() from anon, authenticated;

drop trigger if exists decrement_takeaway_stock_on_paid_order on public.orders;
create trigger decrement_takeaway_stock_on_paid_order
  before insert on public.orders
  for each row
  execute function public.decrement_takeaway_stock_from_order();
