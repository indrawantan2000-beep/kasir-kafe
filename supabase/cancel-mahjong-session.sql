-- Cancel an active Mahjong session (admin only) and return reserved menu stock.
-- This does not create an order, so it is excluded from sales and revenue.

alter table public.mahjong_sessions
  add column if not exists food_stock_reserved boolean not null default false;

create or replace function public.cancel_mahjong_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.mahjong_sessions%rowtype;
  v_product record;
  v_stock integer;
  v_restored jsonb := '[]'::jsonb;
  v_ended_at timestamptz := now();
begin
  if auth.uid() is null then raise exception 'Login is required'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('owner', 'manager')
  ) then
    raise exception 'Hanya admin yang dapat membatalkan sesi';
  end if;

  select * into v_session
  from public.mahjong_sessions
  where id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Sesi Mahjong aktif tidak ditemukan'; end if;

  if coalesce(v_session.food_stock_reserved, false) then
    for v_product in
      select nullif(item->>'product_id', '')::uuid as product_id,
             sum(greatest(0, coalesce((item->>'quantity')::integer, 0)))::integer as quantity
      from jsonb_array_elements(coalesce(v_session.food_items, '[]'::jsonb)) as rows(item)
      where nullif(item->>'product_id', '') is not null
      group by nullif(item->>'product_id', '')::uuid
      order by nullif(item->>'product_id', '')::uuid
    loop
      update public.products
      set stock = coalesce(stock, 0) + v_product.quantity
      where id = v_product.product_id
      returning stock into v_stock;

      if found then
        v_restored := v_restored || jsonb_build_array(jsonb_build_object(
          'product_id', v_product.product_id,
          'quantity', v_product.quantity,
          'stock', v_stock
        ));
      end if;
    end loop;
  end if;

  update public.mahjong_sessions
  set status = 'cancelled', ended_at = v_ended_at, total_amount = 0
  where id = v_session.id;

  return jsonb_build_object('session_id', v_session.id, 'restored_stocks', v_restored);
end;
$$;

revoke all on function public.cancel_mahjong_session(uuid) from public;
grant execute on function public.cancel_mahjong_session(uuid) to authenticated;
