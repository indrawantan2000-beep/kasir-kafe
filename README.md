# Kedai — Kasir Kafe

Aplikasi kasir kafe untuk pesanan dine-in (pilih meja) dan take away, dengan login Supabase Auth, menu dari database, keranjang, dan pencatatan pesanan.

## Konfigurasi Supabase

1. Buat user kasir di Supabase Dashboard → Authentication → Users → Add user. Gunakan email dan password milikmu sendiri; jangan simpan password di repository.
2. Jalankan `supabase/seed-demo-menu.sql` melalui SQL Editor untuk memasukkan 12 menu contoh ke tabel `products`. Skrip aman dijalankan ulang.
3. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` pada Vercel Project Settings → Environment Variables untuk Production dan Preview. Public/publishable key boleh digunakan di frontend; jangan gunakan service role key.
4. Setelah mengubah environment variables, buat deployment baru.

Skema database ada di `supabase/schema.sql`. Menu dan meja dibaca setelah pengguna login. Pesanan baru dibuat dengan status `pending`; total dan pajak saat ini dihitung oleh aplikasi browser dan perlu dipindahkan ke fungsi database sebelum dipakai untuk transaksi operasional.

## Jalankan lokal

Pasang Node.js 20 atau lebih baru, salin `.env.example` menjadi `.env.local`, isi URL dan publishable/anon key Supabase, lalu jalankan `npm install` dan `npm run dev`.

## Deploy

Repository GitHub terhubung ke Vercel. Push perubahan ke branch `main` untuk memicu deployment otomatis. Build command `npm run build`; output directory `dist`.
