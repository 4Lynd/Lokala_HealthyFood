---
name: expo-screen
description: Gunakan saat membuat layar atau fitur di apps/mobile (Expo, Expo Router) untuk user atau kurir.
---
# Layar Expo

- Routing berbasis file (Expo Router). Pisahkan grup rute `(user)` dan `(courier)`; arahkan sesuai peran setelah login.
- Data server lewat TanStack Query; form lewat react-hook-form + zod (skema dari `packages/shared`).
- Token hanya di `expo-secure-store`, bukan AsyncStorage. Refresh token otomatis saat 401.
- Tangani 4 keadaan di setiap layar: loading, kosong, error (dengan tombol coba lagi), sukses.
- Layar bayar: tampilkan QR/VA, hitung mundur kedaluwarsa, dan cek status berkala (polling) sampai PAID/EXPIRED. Jangan menandai lunas dari sisi app.
- Kurir: izin lokasi diminta hanya saat "Mulai Trip"; hentikan pelacakan saat trip selesai; tampilkan penjelasan penggunaan lokasi.
- Peta: `react-native-maps`; key per platform dari konfigurasi, tidak di-hardcode.
- Uji di iOS dan Android (simulator) sebelum selesai. Tambahkan fitur hapus akun di pengaturan.
