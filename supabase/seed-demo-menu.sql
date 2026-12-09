-- Isi produk contoh dengan menu yang saat ini tampil pada prototype kasir.
-- Aman dijalankan berulang: nama produk yang sudah ada tidak akan digandakan.
with seed(name, category_name, price, stock, description) as (
  values
    ('Kopi Susu Aren','Kopi',24000,18,'Kopi susu dengan gula aren'),
    ('Cappuccino','Kopi',28000,12,'Espresso dan steamed milk'),
    ('Caffe Latte','Kopi',28000,15,'Espresso dengan susu'),
    ('Americano','Kopi',22000,20,'Espresso dan air'),
    ('Matcha Latte','Non-kopi',30000,9,'Matcha dengan susu'),
    ('Chocolate','Non-kopi',28000,11,'Minuman cokelat'),
    ('Croissant Butter','Pastry',22000,8,'Croissant butter'),
    ('Banana Bread','Pastry',20000,6,'Roti pisang'),
    ('Chicken Katsu Rice','Makanan',38000,10,'Nasi dengan chicken katsu'),
    ('French Fries','Makanan',25000,14,'Kentang goreng'),
    ('Iced Lemon Tea','Non-kopi',20000,16,'Teh lemon dingin'),
    ('Tiramisu','Pastry',32000,5,'Tiramisu')
)
insert into public.products(name, category_id, price, stock, description)
select seed.name, categories.id, seed.price, seed.stock, seed.description
from seed
join public.categories on categories.name = seed.category_name
where not exists (
  select 1 from public.products existing where existing.name = seed.name
);

grant usage on sequence public.orders_order_number_seq to authenticated;
