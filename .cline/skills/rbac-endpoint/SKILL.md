---
name: rbac-endpoint
description: Gunakan saat membuat atau mengubah endpoint API di apps/api yang butuh autentikasi, peran, atau cek kepemilikan.
---
# Endpoint dengan RBAC

Setiap endpoint wajib memuat, berurutan:
1. Middleware autentikasi (verifikasi JWT access token).
2. Middleware peran: `requireRole("ADMIN")` dan sejenisnya, sesuai `docs/PERMISSIONS.md`.
3. Validasi input Zod (params, query, body) dari `packages/shared`.
4. Cek kepemilikan di service: USER hanya `order.userId === me`, COURIER hanya trip miliknya, CHEF read-only. Jika bukan pemilik, balas 404 (bukan 403) agar tidak membocorkan keberadaan data.
5. Logika di service, bukan di handler. Handler tipis.
6. Respons bersih: jangan kembalikan `passwordHash`, token, atau field internal.

Test minimal per endpoint: sukses; 401 tanpa token; 403 peran salah; 404 data milik orang lain (IDOR); 400 input salah.
Tambahkan audit log untuk aksi ADMIN yang mengubah data.
