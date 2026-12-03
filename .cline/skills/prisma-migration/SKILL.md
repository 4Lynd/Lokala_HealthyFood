---
name: prisma-migration
description: Gunakan saat mengubah skema Prisma, membuat migrasi, index, enum, atau seed di packages/db.
---
# Prisma migration

1. Baca `packages/db/prisma/schema.prisma` dan bagian PRD "Entitas data" sebelum mengubah.
2. Aturan skema: id `String @id @default(cuid())`; uang `Int`; status memakai `enum`; `createdAt`/`updatedAt` di setiap model; FK selalu diberi `@@index`; kolom unik untuk nomor nota, `event_id`, `providerRef`, `idempotencyKey`.
3. Jalankan `pnpm --filter db prisma format` dan `pnpm --filter db prisma validate`.
4. Buat migrasi: `pnpm --filter db prisma migrate dev --name <deskripsi_singkat>`. Baca SQL yang dihasilkan; **jangan** menerima migrasi yang menghapus kolom/tabel tanpa persetujuan.
5. Perbarui seed (1 akun per peran, 1 paket contoh, pengaturan depot) dan `docs/PERMISSIONS.md` jika ada resource baru.
6. Jalankan `pnpm typecheck` karena Prisma Client berubah.
7. Catat keputusan skema di `docs/STATUS.md`.
