---
name: invoice-pdf
description: Gunakan saat membuat nomor nota, PDF nota pembayaran/pembatalan, penyimpanan file, dan signed URL.
---
# Nota PDF

- Nomor dari sequence database: `INV/YYYY/MM/NNNNNN` (pembayaran) dan `RFD/YYYY/MM/NNNNNN` (pembatalan). Unik, tidak pernah diubah atau dipakai ulang.
- Terbit hanya di transaksi yang sama dengan perubahan status PAID (atau REFUNDED). Order belum lunas tidak boleh punya nota.
- Isi: data UMKM, nama + alamat pemesan, rincian paket per hari + catatan, total, metode, waktu bayar, referensi gateway. Untuk nota pembatalan: rujukan nomor nota asli dan nominal refund.
- Render di server (`@react-pdf/renderer` atau `pdf-lib`), simpan ke storage privat, unduh lewat signed URL berumur pendek; cek kepemilikan sebelum membuat URL.
- Cetak ulang oleh ADMIN tidak membuat nomor baru.
- Test: order PENDING → 404/403 saat minta nota; nomor berurutan dan unik pada dua pembayaran bersamaan.
