# Aturan keamanan dan pembayaran (wajib)

- Dilarang menaruh secret, API key, atau token di kode, test, log, atau commit. Gunakan environment variable; sediakan `.env.example` tanpa nilai asli. Jangan membaca atau menampilkan isi `.env`.
- Setiap endpoint non-publik: autentikasi + cek peran di server + cek kepemilikan data. Menyembunyikan menu di UI bukan otorisasi.
- Harga/total selalu dihitung server dari database. Jangan percaya angka dari client.
- Status "lunas" hanya berubah lewat webhook terverifikasi (signature/token) dan pengecekan status ke gateway. Tidak dari redirect, tidak dari klik client.
- Webhook harus idempotent (`payment_events.event_id` unik) dan membalas cepat.
- Perubahan status pembayaran + penerbitan nota terjadi dalam satu transaksi DB. Refund memakai row lock dan idempotency key.
- Jangan log data pribadi (alamat penuh, token, nomor rekening). Mask di log.
- Password argon2id. Token refresh disimpan ter-hash. Mobile: `expo-secure-store`.
- Google Maps: key browser/Android/iOS/server dipisah dan dibatasi. Key server tidak pernah dikirim ke client.
- Teks dari user (catatan, alamat, nama) dianggap tidak tepercaya: escape saat render, jangan `dangerouslySetInnerHTML`.
- Perintah terminal berisiko (hapus massal, drop database, `git push --force`, deploy produksi) harus meminta persetujuan manual. Jangan aktifkan auto-approve untuk perintah.
- Dilarang menulis password atau URL database lengkap di perintah terminal. Gunakan variabel lingkungan (`$TEST_DATABASE_URL`) atau file `.env.test` yang dimuat otomatis. Jika output terminal memuat password, hentikan dan beri tahu pemilik.