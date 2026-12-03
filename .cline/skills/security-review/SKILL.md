---
name: security-review
description: Gunakan saat meninjau keamanan sebelum rilis atau setelah fitur auth, pembayaran, refund, peta, atau data pribadi selesai.
---
# Checklist review keamanan

Autentikasi: argon2id; access token pendek; refresh rotasi dan bisa dicabut; rate limit login; pesan error tidak membocorkan keberadaan akun.
Otorisasi: setiap endpoint punya cek peran **dan** kepemilikan (cari IDOR: ganti ID di URL milik user lain); chef read-only; kurir hanya trip sendiri.
Pembayaran/refund: lunas hanya dari webhook terverifikasi; idempotensi; transaksi atomik; tidak ada float; total dari server; refund tak melebihi dana; race condition diuji.
Input/output: Zod di semua input; escape catatan user; tidak ada `dangerouslySetInnerHTML`; respons tanpa field internal; CORS ketat; header keamanan.
Secret: tidak ada key di repo/riwayat git; `.env.example` tanpa nilai; key Google dipisah dan dibatasi (referrer/package+SHA-1/bundle ID/IP); budget alert aktif.
Data pribadi: log tidak memuat alamat/token/rekening; hapus akun berfungsi; lokasi kurir hanya saat trip aktif.
Dependensi: `pnpm audit`; versi dikunci; tidak ada paket yang tidak dikenal.
Operasional: backup DB, staging terpisah, Sentry aktif, perintah berisiko butuh persetujuan.

Keluaran: tulis temuan ke `docs/REVIEW.md` dengan keparahan (Kritis/Tinggi/Sedang/Rendah), lokasi file, bukti, dan saran perbaikan. Jangan memperbaiki langsung kecuali diminta.
