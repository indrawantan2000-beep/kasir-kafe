# Kedai — Kasir Kafe

MVP kasir kafe dengan pesanan dine-in (pilih meja) dan take away, pencarian/kategori menu, keranjang, pajak demo 10%, dan pilihan pembayaran.

## Jalankan lokal

Pasang Node.js 20 atau lebih baru, lalu jalankan `npm install` dan `npm run dev`. Salin `.env.example` menjadi `.env.local` dan isi URL serta anon key Supabase agar transaksi tersimpan. Tanpa kredensial, tampilan demo tetap bisa dijalankan dan transaksi hanya disimpan sementara.

## Siapkan Supabase

Jalankan `supabase/schema.sql` di SQL Editor. Skema menyiapkan kategori, produk, 12 meja, pesanan, item pesanan, dan profil. Tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` ke environment lokal dan Vercel.

**Sebelum dipakai untuk operasional:** policy SQL saat ini hanya untuk demo, dan transaksi demo mengirim total dari browser. Ganti policy dengan aturan berbasis Supabase Auth/role/outlet, gunakan fungsi database untuk menghitung harga dan pajak dari data tepercaya serta menyimpan item atomik, dan jangan letakkan service role key di browser.

## GitHub dan Vercel

Push folder ini ke repository GitHub, lalu impor repository di Vercel. Build command: `npm run build`; output: `dist`. Isi kedua variabel Supabase pada pengaturan Vercel untuk Preview dan Production.
