---
name: refund-flow
description: Gunakan saat membuat fitur pembatalan per hari, persetujuan admin, refund, atau nota pembatalan.
---
# Refund per hari

Alur: `REQUESTED → APPROVED|REJECTED → PROCESSING → REFUNDED|FAILED`.

Pengajuan (USER):
- Eligibility dihitung dari waktu pengajuan terhadap batas pembatalan di `settings`. Hari IN_PRODUCTION atau sesudahnya ditolak.
- Set OrderDay=CANCEL_PENDING, buat `refunds` + `refund_items` (satu OrderDay hanya boleh sekali, unique).
- Nominal dihitung server.

Persetujuan (ADMIN):
- Dalam transaksi dengan row lock pada payment: pastikan `refundedAmount + amount <= paidAmount`.
- APPROVED → OrderDay=CANCELLED (keluar dari rekap chef dan rute kurir).
- Eksekusi lewat `idempotencyKey`: refund API gateway bila didukung, payout ke rekening/e-wallet, atau manual (admin isi nomor referensi).
- Status akhir via webhook terverifikasi atau input manual admin; update `payment.status` ke PARTIALLY_REFUNDED/REFUNDED.
- Terbitkan nota pembatalan `RFD/YYYY/MM/NNNNNN`. Nota asli tidak diubah.

Wajib: audit log setiap aksi; alasan wajib saat menolak; rekening tujuan payout dienkripsi dan namanya divalidasi.
Test: dua pengajuan bersamaan tidak melebihi dana; hari yang sama tidak bisa direfund dua kali; user tidak bisa menyetujui sendiri.
