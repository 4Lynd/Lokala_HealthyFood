---
name: write-tests
description: Gunakan saat menulis atau memperbaiki test (Vitest) untuk API, service, atau fungsi murni.
---
# Menulis test

- Vitest. Nama test menjelaskan perilaku: `menolak refund melebihi dana`.
- Fungsi murni: unit test tanpa mock. Service/API: database test terpisah (schema/DB sementara), data dibuat lewat factory, bersihkan antar test.
- Gateway selalu `MockPaymentProvider`; jangan memanggil jaringan sungguhan.
- Wajib kasus gagal: 401, 403, 404 (IDOR), input salah, duplikat/idempotensi, race (dua permintaan bersamaan).
- Waktu: gunakan fake timers atau jam yang disuntikkan; jangan bergantung pada jam asli.
- Jangan melemahkan assertion atau menghapus test agar hijau. Jika test salah, jelaskan alasannya dulu.
- Laporkan hasil `pnpm test` apa adanya, termasuk yang gagal.
