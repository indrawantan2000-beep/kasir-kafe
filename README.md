# Kedai — Kasir Mahjong & Resto

Aplikasi kasir untuk sewa meja Mahjong per jam dan pesanan resto, dengan ringkasan dashboard, login Supabase Auth, pilihan meja, dan penyimpanan transaksi.

## Supabase

1. Jalankan `supabase/schema.sql` jika project belum memiliki tabel dasar.
2. Jalankan `supabase/seed-demo-menu.sql` untuk menu resto contoh.
3. Jalankan `supabase/product-management.sql` untuk mengizinkan pengelolaan katalog dan membuat bucket foto produk.
4. Jalankan `supabase/mahjong-rental.sql` untuk membuat 10 meja Mahjong dan sesi sewa. Meja 1–6 memakai tarif Rp60.000 jam pertama, Rp40.000 jam kedua, lalu Rp30.000 per jam. Meja VIP 7–10 memakai Rp80.000, Rp65.000, lalu Rp50.000 per jam. Script ini juga menyiapkan penyimpanan pesanan pada sesi aktif dan fungsi untuk menutup sesi serta membuat satu tagihan gabungan.
5. Perhitungan memberi toleransi 15 menit setelah setiap batas jam sebelum tarif jam berikutnya ditambahkan.
6. Buat akun kasir di Authentication → Users. Aplikasi memakai `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.

Jalankan ulang `supabase/mahjong-rental.sql` setelah ada pembaruan fitur Mahjong. Script menambah kolom dan fungsi secara aman tanpa menghapus sesi atau transaksi yang ada.

Saat sesi Mahjong aktif, pilih menu makanan/minuman pada halaman meja. Pesanan tersimpan bersama sesi. Pilih metode pembayaran lalu tekan **Selesaikan sesi & tagih** untuk menyimpan satu bill berisi sewa, menu, dan pajak makanan 10% dalam satu transaksi database.

Menu **Produk** dipakai untuk menambah, mengubah nama, foto, kategori, dan harga, serta menonaktifkan produk. Stok dikelola terpisah. Foto diunggah ke bucket `product-images` dan tampil pada kartu menu resto serta Mahjong. Tombol **Hapus** menonaktifkan produk agar catatan transaksi lama tetap aman.

Meja sewa Mahjong dan meja dine-in resto disimpan terpisah. Dashboard menghitung omzet dari transaksi yang berstatus paid dan sesi Mahjong yang sudah selesai. Perhitungan harga/pajak order resto masih berada di browser dan perlu dipindahkan ke database sebelum operasional penuh.

## Jalankan lokal

Salin `.env.example` menjadi `.env.local`, isi variabel Supabase, lalu jalankan `npm install` dan `npm run dev`.

## Deploy

Push perubahan ke branch `main`; Vercel akan menjalankan deploy otomatis. Build command `npm run build`, output `dist`.
