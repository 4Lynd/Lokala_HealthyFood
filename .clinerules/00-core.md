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

## Stack (tetap)
- TypeScript strict. Monorepo pnpm + Turborepo.
- `apps/web` Next.js App Router + Tailwind. `apps/mobile` Expo + Expo Router. `apps/api` Hono + `@hono/zod-openapi`.
- `packages/db` Prisma + PostgreSQL. `packages/shared` skema Zod, enum, konstanta. `packages/routing` fungsi murni zona/rute.
- Test: Vitest. Lint: ESLint + Prettier.

## Konvensi kode
- Tidak ada `any` tanpa alasan tertulis. Validasi semua input dengan Zod di batas sistem.
- Uang = `Int` rupiah. Waktu disimpan UTC, ditampilkan Asia/Jakarta.
- Error API berbentuk `{ error: { code, message } }`; jangan bocorkan detail internal.
- Commit: `feat(api): ...`, `fix(db): ...`, `test(pay): ...`.
