---
name: route-clustering
description: Gunakan saat membuat pengelompokan zona arah mata angin, pembagian per kurir, atau opsi rute A-D di packages/routing dan modul trips.
---
# Zona dan rute

Fungsi murni di `packages/routing` (tanpa jaringan, deterministik, unit-tested):
- `haversineKm(a, b)`.
- `bearingDeg(depot, point)` → 0–360 (0 = utara, searah jarum jam).
- `sectorOf(bearing, sectors: 4 | 8)` → N, NE, E, SE, S, SW, W, NW. Uji batas (mis. 359.9° dan 0°, 22.5°).
- `clusterByCapacity(points, capacity)`: urutkan menurut jarak dari depot, bentuk kelompok nearest-neighbor greedy sampai kapasitas penuh.
- `orderStops(points, start)`: nearest-neighbor untuk urutan stop (fallback tanpa API).

Opsi rute di lapisan adapter (Google Routes API):
- A jarak terpendek (optimasi urutan, tanpa traffic); B tercepat (dengan traffic); C urutan sektor hasil sweep; D hindari tol/jalan utama.
- Verifikasi batas waypoint per request di dokumentasi resmi; bagi kelompok bila melebihi.
- Cache hasil per (kelompok, opsi). Jika API gagal/kuota habis: fallback haversine + nearest-neighbor dan tandai `estimated=true`.
- Simpan ke `route_options`: jarak, durasi, urutan stop, polyline.

Test: titik tepat di batas sektor, depot sama dengan titik, 0 dan 1 titik, kapasitas lebih besar dari jumlah titik, determinisme (input sama → output sama).
