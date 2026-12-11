-- Store billed Mahjong rental hours in the order line quantity and display them in receipts.
begin;
create or replace function public.finish_mahjong_session(
  p_session_id uuid,
  p_payment_method text,
  p_food_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.mahjong_sessions%rowtype;
  v_food_items jsonb;
  v_table_number integer;
  v_ended_at timestamptz := now();
  v_minutes integer;
  v_billed_hours integer;
  v_rental_amount integer;
  v_food_subtotal integer;
  v_food_tax integer;
  v_total integer;
  v_order_id uuid;
  v_order_number bigint;
  v_items jsonb;
begin
  if auth.uid() is null then raise exception 'Login is required'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'A cashier profile is required';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'qris', 'debit') then
    raise exception 'Invalid payment method';
  end if;

  select * into v_session
  from public.mahjong_sessions
  where id = p_session_id and status = 'active'
  for update;
  if not found then raise exception 'Active Mahjong session was not found'; end if;
  v_food_items := coalesce(p_food_items, v_session.food_items, '[]'::jsonb);

  select table_number into v_table_number
  from public.mahjong_tables where id = v_session.table_id;
  v_minutes := greatest(0, ceil(extract(epoch from (v_ended_at - v_session.started_at)) / 60.0)::integer);
  v_billed_hours := greatest(1, ceil(greatest(0, v_minutes - 15) / 60.0)::integer);
  v_rental_amount := v_session.rate_hour_1
    + case when v_billed_hours >= 2 then v_session.rate_hour_2 else 0 end
    + greatest(0, v_billed_hours - 2) * v_session.rate_hour_3plus;
  v_food_subtotal := coalesce((
    select sum((item->>'unit_price')::integer * (item->>'quantity')::integer)
    from jsonb_array_elements(v_food_items) as food_rows(item)
  ), 0);
  v_food_tax := round(v_food_subtotal * 0.1)::integer;
  v_total := v_rental_amount + v_food_subtotal + v_food_tax;

  select coalesce(jsonb_agg(item), '[]'::jsonb) into v_items
  from (
    select jsonb_build_object(
      'product_id', null,
      'product_name', 'Sewa Mahjong Meja ' || lpad(v_table_number::text, 2, '0'),
      'unit_price', round(v_rental_amount::numeric / v_billed_hours)::integer, 'quantity', v_billed_hours, 'subtotal', v_rental_amount
    ) as item
    union all
    select jsonb_build_object(
      'product_id', food->>'product_id', 'product_name', food->>'product_name',
      'unit_price', (food->>'unit_price')::integer, 'quantity', (food->>'quantity')::integer,
      'subtotal', (food->>'unit_price')::integer * (food->>'quantity')::integer
    )
    from jsonb_array_elements(v_food_items) as food_rows(food)
  ) line_items;

  insert into public.orders(order_type, table_number, status, payment_method, subtotal, tax, total, items, notes, paid_at, created_by)
  values ('dine_in', v_table_number, 'paid', p_payment_method, v_rental_amount + v_food_subtotal,
    v_food_tax, v_total, v_items, 'Tagihan gabungan sewa Mahjong dan resto', v_ended_at, auth.uid())
  returning id, order_number into v_order_id, v_order_number;

  insert into public.order_items(order_id, product_id, product_name, unit_price, quantity, subtotal)
  values (v_order_id, null, 'Sewa Mahjong Meja ' || lpad(v_table_number::text, 2, '0'), round(v_rental_amount::numeric / v_billed_hours)::integer, v_billed_hours, v_rental_amount);

  insert into public.order_items(order_id, product_id, product_name, unit_price, quantity, subtotal)
  select v_order_id, nullif(food->>'product_id', '')::uuid, food->>'product_name',
    (food->>'unit_price')::integer, (food->>'quantity')::integer,
    (food->>'unit_price')::integer * (food->>'quantity')::integer
  from jsonb_array_elements(v_food_items) as food_rows(food);

  update public.mahjong_sessions
  set status = 'completed', ended_at = v_ended_at, total_amount = v_rental_amount, food_items = v_food_items
  where id = v_session.id;

  return jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_number, 'total', v_total,
    'rental_amount', v_rental_amount, 'billed_hours', v_billed_hours, 'food_subtotal', v_food_subtotal, 'food_tax', v_food_tax
  );
end;
$$;

revoke all on function public.finish_mahjong_session(uuid, text, jsonb) from public;
grant execute on function public.finish_mahjong_session(uuid, text, jsonb) to authenticated;
-- Backfill completed Mahjong orders by matching the exact session end and order payment timestamp.
with matched_sessions as (
  select o.id as order_id, o.table_number, s.total_amount,
    greatest(1, ceil(greatest(0,
      ceil(extract(epoch from (s.ended_at - s.started_at)) / 60.0)::integer - 15
    ) / 60.0)::integer) as billed_hours
  from public.orders o
  join public.mahjong_sessions s on s.ended_at = o.paid_at
  join public.mahjong_tables t on t.id = s.table_id and t.table_number = o.table_number
  where o.status = 'paid'
    and s.status = 'completed'
    and s.started_at is not null
    and s.ended_at is not null
    and o.table_number is not null
), updated_orders as (
  update public.orders o
  set items = (
    select coalesce(jsonb_agg(
      case
        when item->>'product_name' = 'Sewa Mahjong Meja ' || lpad(m.table_number::text, 2, '0') then
          jsonb_set(
            jsonb_set(item, '{quantity}', to_jsonb(m.billed_hours), true),
            '{unit_price}', to_jsonb(round(m.total_amount::numeric / m.billed_hours)::integer), true
          )
        else item
      end order by line.ordinality
    ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) with ordinality as line(item, ordinality)
  )
  from matched_sessions m
  where o.id = m.order_id
    and exists (
      select 1 from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) line(item)
      where item->>'product_name' = 'Sewa Mahjong Meja ' || lpad(m.table_number::text, 2, '0')
    )
  returning o.id
)
update public.order_items oi
set quantity = m.billed_hours,
    unit_price = round(m.total_amount::numeric / m.billed_hours)::integer,
    subtotal = m.total_amount
from matched_sessions m
where oi.order_id = m.order_id
  and oi.product_id is null
  and oi.product_name = 'Sewa Mahjong Meja ' || lpad(m.table_number::text, 2, '0');
commit;


