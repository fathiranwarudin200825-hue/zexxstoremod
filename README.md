# ZEXX STORE

Toko berbahasa Indonesia dengan checkout QRIS manual, riwayat transaksi, dan CS Center Live. Katalog baru menampilkan contoh yang tidak bisa dibayar sampai pemilik menambahkan produk aktif.

## Membuka toko

1. Deploy proyek ke Netlify. Netlify Identity diaktifkan lewat konfigurasi proyek; pastikan pendaftaran terbuka dan Google aktif di **Identity → Registration → External providers**. Pengaturan default OAuth Netlify tidak memerlukan kredensial Google buatan sendiri.
2. Masuk dengan akun Google pemilik yang ditentukan. Pilih **Panel Admin**, lalu buat kategori dan tambahkan produk. Produk bisa disembunyikan tanpa menghapus riwayat pesanan.
3. Di **Pengaturan QRIS**, pindai QR yang disediakan dan pastikan nama merchant benar di aplikasi pembayaran. Jika perlu, unggah QRIS merchant yang baru. Perubahan QR hanya berlaku pada pesanan baru.

## Alur pesanan dan dukungan

- Pembeli bisa checkout tanpa login. Riwayat tamu terkait browser yang digunakan, sedangkan pesanan yang dibuat saat masuk terkait akun Google tersebut.
- Checkout membuat nomor transaksi dan menahan stok selama 20 menit. Pembeli membayar nominal yang ditampilkan dan wajib mengirim screenshot agar pesanan masuk antrean verifikasi. Jika sudah membayar setelah penahanan berakhir, pembeli masih bisa mengirim bukti untuk diperiksa.
- Admin harus mencocokkan nominal, waktu, dan referensi di mutasi QRIS merchant sebelum menyetujui. Referensi yang sama tidak bisa digunakan untuk pesanan lain. Persetujuan mengurangi stok dalam satu transaksi database. Bukti yang ditolak bisa diperbaiki tanpa membayar ulang.
- CS Center memerlukan akun Google. Bot memberikan bantuan singkat, lalu tombol **Hubungi Admin** meneruskan percakapan ke kotak masuk **CS Live**. Percakapan aktif diperbarui setiap lima detik. Gambar dan PDF sampai 4 MB hanya bisa diunduh oleh pembeli terkait dan admin.
