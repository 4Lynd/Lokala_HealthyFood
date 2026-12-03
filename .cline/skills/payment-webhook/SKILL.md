---
name: payment-webhook
description: Gunakan saat membuat pembayaran QRIS/VA, handler webhook gateway, rekonsiliasi, atau penerbitan nota setelah lunas.
---
# Pembayaran dan webhook

Struktur: `PaymentProvider` (interface) → `MockPaymentProvider` (dev/test) → adapter gateway asli. Kode bisnis hanya memakai interface.

Membuat pembayaran:
- Hitung total di server dari `order_days`. Kedaluwarsa = min(jendela bayar, cut-off).
- Panggil provider (`createQris` / `createVirtualAccount`) dengan `order_id` dan `expiresAt`. Simpan `providerRef`, `qrString`/`vaNumber`.

Handler webhook (urutan tetap):
1. Verifikasi signature/callback token. Gagal → 401, tidak diproses.
2. Insert `payment_events` dengan `event_id` unik. Duplikat → balas 200 tanpa memproses ulang.
3. Cocokkan `order_id` dan `amount` dengan database. Beda → tandai anomali, jangan lunas.
4. Konfirmasi status ke API gateway.
5. Satu transaksi DB: payment=PAID, order=PAID, terbit `INV/YYYY/MM/NNNNNN` dari sequence, catat `status_logs`.
6. Kirim notifikasi dan buat PDF nota lewat antrean (di luar transaksi). Balas 200 cepat.

Rekonsiliasi: job berkala untuk payment PENDING mendekati kedaluwarsa, tanya status ke gateway.
Test wajib: webhook ganda tidak menggandakan; signature salah ditolak; amount tidak cocok ditolak; bayar setelah kedaluwarsa masuk antrean tinjau admin.
