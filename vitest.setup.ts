import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertTestDatabaseUrl } from './apps/api/src/test-support/database-guard';


// Muat .env.test (jika ada). Variabel yang sudah ada di environment tidak ditimpa.
const envFile = resolve(process.cwd(), '.env.test');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || !m[1]) continue;
    const key = m[1];
    const value = (m[2] ?? '').replace(/^["']|["']$/g, '');
    process.env[key] ??= value;
  }
}

// Test selalu berjalan dengan NODE_ENV=test agar override rate-limit khusus test
// (header x-rate-limit-key) aktif, apa pun NODE_ENV yang di-export di shell.
process.env.NODE_ENV = 'test';

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error('TEST_DATABASE_URL belum diatur. Buat file .env.test (lihat .env.example).');
}

// Pengaman: daftar izin, "_test", host lokal, dan larangan timesheet (lihat database-guard.ts).
assertTestDatabaseUrl(url);

// Semua kode yang membaca DATABASE_URL (Prisma, apps/api) akan memakai database test.
process.env.DATABASE_URL = url;

// Pemeriksaan ulang pada nilai akhir, sebelum PrismaClient dibuat.
assertTestDatabaseUrl(process.env.DATABASE_URL);