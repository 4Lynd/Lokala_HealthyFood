// Pengaman database untuk test: test hanya boleh berjalan di database test lokal.
// Dipakai oleh vitest.setup.ts sebelum PrismaClient dibuat.
// Pesan error hanya memuat nama database, tidak pernah password atau URL lengkap.

// Daftar izin. Database test baru ditambahkan di sini secara sengaja.
export const ALLOWED_TEST_DATABASES: readonly string[] = ['marketfood_test'];

const ALLOWED_HOSTS: readonly string[] = ['localhost', '127.0.0.1'];

// Mengembalikan nama database bila URL lolos semua pemeriksaan; melempar Error bila tidak.
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) {
    throw new Error('URL database test belum diatur (nama database kosong). Dibatalkan.');
  }

  let dbName = '';
  let host = '';
  try {
    const parsed = new URL(url);
    dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    host = parsed.hostname;
  } catch {
    throw new Error('URL database test tidak valid. Dibatalkan.');
  }

  if (dbName === '') {
    throw new Error('Nama database test kosong. Dibatalkan.');
  }
  if (dbName.toLowerCase().includes('timesheet')) {
    throw new Error(
      `Database "${dbName}" milik proyek lain (timesheet) dan DILARANG dipakai test. Dibatalkan.`,
    );
  }
  if (!ALLOWED_TEST_DATABASES.includes(dbName)) {
    throw new Error(
      `Database "${dbName}" tidak ada dalam daftar izin test (${ALLOWED_TEST_DATABASES.join(', ')}). Dibatalkan.`,
    );
  }
  if (!dbName.includes('_test')) {
    throw new Error(`Nama database test "${dbName}" harus mengandung "_test". Dibatalkan.`);
  }
  if (!ALLOWED_HOSTS.includes(host)) {
    throw new Error(
      `Host database test untuk "${dbName}" harus localhost atau 127.0.0.1 (ditemukan: "${host}"). Dibatalkan.`,
    );
  }
  return dbName;
}
