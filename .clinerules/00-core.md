# Aturan inti proyek Market Food

## Bahasa
- Jelaskan dan berdiskusi dalam **Bahasa Indonesia**. Identifier kode, nama commit, dan komentar kode dalam **Bahasa Inggris**.

## Sumber kebenaran
- Produk: `docs/PRD.md`. Peran agent: `AGENTS.md`. Progres: `docs/STATUS.md`.
- Awal tugas: baca STATUS.md. Akhir tugas: perbarui STATUS.md.
- Ragu atau PRD ambigu: **tanya**, jangan menebak diam-diam.

## Cara kerja
- Mulai selalu di Plan mode, ajukan rencana singkat, tunggu persetujuan.
- Tugas kecil (±5 file). Satu perubahan logis per commit.
- Jangan menambah dependency di luar daftar stack tanpa bertanya dulu.
- Jangan mengubah file di luar cakupan agent yang aktif.
- Jangan menghapus atau menulis ulang test agar lulus; perbaiki kodenya.
- Sebelum menyatakan selesai: `pnpm typecheck && pnpm lint && pnpm test` harus hijau. Laporkan hasil sebenarnya, jangan mengarang.
- Tanggal di `docs/STATUS.md` harus dari perintah `date +%F`. Jangan menebak atau mengarang tanggal.

## Stack (tetap)
- TypeScript strict. Monorepo pnpm + Turborepo.
- `apps/web` Next.js App Router + Tailwind. `apps/mobile` Expo + Expo Router. `apps/api` Hono + `@hono/zod-openapi`.
- `packages/db` Prisma + PostgreSQL. `packages/shared` skema Zod, enum, konstanta. `packages/routing` fungsi murni zona/rute.
- Test: Vitest. Lint: ESLint + Prettier.

## Database dan lingkungan lokal
- Database proyek ini hanya `marketfood_dev` (pengembangan) dan `marketfood_test` (test), lewat role `marketfood`.
- DILARANG membaca, mengubah, atau menghapus database `timesheet`, `timesheet_db`, `timesheet_test`, atau database lain di mesin ini.
- DILARANG menjalankan `prisma migrate reset`, `DROP`, `TRUNCATE`, atau membuat/menghapus database tanpa persetujuan eksplisit.
- Jangan membuka atau menampilkan isi `.env`. Hanya `.env.example` (berisi placeholder) yang boleh dibaca dan diubah.
- Test harus berjalan di `marketfood_test` lewat `TEST_DATABASE_URL`. Jangan menulis URL database langsung di kode.
- Password akun seed hanya password dummy untuk pengembangan. Jangan mencetaknya ke log atau menaruhnya di dokumen.
- Setelah migrasi baru dibuat, terapkan juga ke `marketfood_test` (`migrate deploy` dengan `DATABASE_URL` dari `.env.test`), jika tidak test akan gagal dengan "relation does not exist".

## Konvensi kode
- Tidak ada `any` tanpa alasan tertulis. Validasi semua input dengan Zod di batas sistem.
- Uang = `Int` rupiah. Waktu disimpan UTC, ditampilkan Asia/Jakarta.
- Error API berbentuk `{ error: { code, message } }`; jangan bocorkan detail internal.
- Kode error API memakai set tetap: `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `VALIDATION_ERROR`, `RATE_LIMITED`. Tambahkan yang baru hanya setelah bertanya.
- Commit: `feat(api): ...`, `fix(db): ...`, `test(pay): ...`.