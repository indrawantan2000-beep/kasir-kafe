begin;

create or replace function public.snapshot_mahjong_order_table_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
  v_number text;
begin
  if new.order_type <> 'dine_in' or new.table_number is null
      or jsonb_typeof(new.items) is distinct from 'array' then
    return new;
  end if;

  v_number := new.table_number::text;
  if length(v_number) < 2 then v_number := '0' || v_number; end if;
  select nullif(btrim(name), '') into v_name
  from public.mahjong_tables where table_number = new.table_number;
  if v_name is null or v_name = 'Meja Mahjong ' || v_number then
    v_name := 'Regular ' || v_number;
  end if;

  select coalesce(jsonb_agg(
    case when item->>'product_name' like 'Sewa Mahjong %'
      and nullif(btrim(item->>'table_name'), '') is null
      then item || jsonb_build_object('table_name', v_name)
      else item end order by position
  ), '[]'::jsonb)
  into new.items
  from jsonb_array_elements(new.items) with ordinality as entries(item, position);
  return new;
end;
$$;

drop trigger if exists snapshot_mahjong_order_table_name on public.orders;
create trigger snapshot_mahjong_order_table_name
before insert or update of items on public.orders
for each row execute function public.snapshot_mahjong_order_table_name();

-- Use the existing table name for older receipts that have no saved name.
update public.orders
set items = items
where order_type = 'dine_in'
  and exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end
    ) as entries(item)
    where item->>'product_name' like 'Sewa Mahjong %'
      and nullif(btrim(item->>'table_name'), '') is null
  );

commit;
