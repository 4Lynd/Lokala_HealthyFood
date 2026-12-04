import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };
let hashPassword: (password: string) => Promise<string>;
let verifyPassword: (hash: string, password: string) => Promise<boolean>;

const DATABASE_URL = 'postgresql://lynd@localhost:5432/marketfood_dev';

process.env.DATABASE_URL = DATABASE_URL;

const TEST_USER_EMAIL = 'auth-test-user@example.com';
const TEST_ADMIN_EMAIL = 'auth-test-admin@example.com';
const TEST_PASSWORD = 'TestPassword123!';

const registeredEmails: string[] = [];

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  const contentType = res.headers.get('content-type') ?? '';
  const parsed =
    contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body: parsed, headers: res.headers };
}

async function postAuth(
  path: string,
  body: unknown,
  headers?: Record<string, string>,
) {
  return request('POST', path, body, headers);
}

let loginSeq = 0;
async function login(email: string, password: string) {
  const key = `login-test-${Date.now()}-${loginSeq++}`;
  return postAuth('/api/v1/login', { email, password }, { 'x-rate-limit-key': key });
}

async function getAuth(
  path: string,
  accessToken?: string,
  headers?: Record<string, string>,
) {
  const h: Record<string, string> = {};
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return request('GET', path, undefined, { ...headers, ...h });
}

describe('Auth (M2)', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;
    const authLib = await import('../../lib/auth');
    hashPassword = authLib.hashPassword;
    verifyPassword = authLib.verifyPassword;

    await cleanupEmails([TEST_USER_EMAIL, TEST_ADMIN_EMAIL]);

    const passwordHash = await hashPassword(TEST_PASSWORD);
    await db.user.create({
      data: { email: TEST_USER_EMAIL, passwordHash, role: 'USER' },
    });
    await db.user.create({
      data: { email: TEST_ADMIN_EMAIL, passwordHash, role: 'ADMIN' },
    });
  });

  afterAll(async () => {
    await cleanupEmails([TEST_USER_EMAIL, TEST_ADMIN_EMAIL, ...registeredEmails]);
    await db.$disconnect();
  });

  describe('POST /register', () => {

    it('membuat user baru dan mengembalikan token (201)', async () => {
      const email = `auth-register-${Date.now()}@example.com`;
      registeredEmails.push(email);
      const res = await postAuth('/api/v1/register', {
        email,
        password: 'Secret1234!',
      });

      expect(res.status).toBe(201);
      const body = res.body as {
        user: unknown;
        accessToken: string;
        refreshToken: string;
        accessTokenExpiresIn: number;
      };
      expect(body.accessToken).toBeTruthy();
      expect(body.refreshToken).toBeTruthy();
      expect(body.accessTokenExpiresIn).toBe(15 * 60);
      expect((body.user as { email: string }).email).toBe(email);
      expect((body.user as { passwordHash?: unknown }).passwordHash).toBeUndefined();

      const user = await db.user.findUnique({ where: { email } });
      expect(user).toBeTruthy();
      expect(user!.passwordHash).not.toBe('');
      expect(user!.passwordHash).not.toBe(TEST_PASSWORD);
      await db.refreshToken.deleteMany({ where: { userId: user!.id } });
      await db.user.deleteMany({ where: { email } });
    });

    it('menolak email duplikat (409)', async () => {
      const res = await postAuth('/api/v1/register', {
        email: TEST_USER_EMAIL,
        password: 'Secret1234!',
      });
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');
    });

    it('menolak body tidak valid (400)', async () => {
      const res = await postAuth('/api/v1/register', { email: 'not-an-email' });
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /login', () => {
    it('login berhasil dengan password benar (200)', async () => {
      const res = await login(TEST_USER_EMAIL, TEST_PASSWORD);
      expect(res.status).toBe(200);
      const body = res.body as { accessToken: string; refreshToken: string };
      expect(body.accessToken).toBeTruthy();
      expect(body.refreshToken).toBeTruthy();
    });

    it('menolak password salah (401, pesan generik)', async () => {
      const res = await login(TEST_USER_EMAIL, 'WrongPassword123!');
      expect(res.status).toBe(401);
      expect((res.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');
    });

    it('menolak email tidak terdaftar dengan pesan yang sama (401)', async () => {
      const res = await login('no-such-user@example.com', 'Secret1234!');
      expect(res.status).toBe(401);
      expect((res.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('Rate limit login', () => {

    it('menolak setelah melebihi batas percobaan (429)', async () => {
      const key = `rate-limit-${Date.now()}`;
      const headers = { 'x-rate-limit-key': key };
      let lastStatus: number | null = null;
      for (let i = 0; i < 6; i++) {
        const res = await postAuth('/api/v1/login', {
          email: TEST_USER_EMAIL,
          password: 'WrongPassword123!',
        }, headers);
        lastStatus = res.status;
      }
      expect(lastStatus).toBe(429);
    });

    it('tidak mempercayai header x-rate-limit-key di luar environment test (429)', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        try {
          const email = `rl-spoof-${Date.now()}@example.com`;
          let lastStatus = 0;
          for (let i = 0; i < 6; i++) {
            const res = await postAuth(
              '/api/v1/login',
              { email, password: 'WrongPassword123!' },
              { 'x-rate-limit-key': `spoof-${i}` },
            );
            lastStatus = res.status;
          }
          expect(lastStatus).toBe(429);
        } finally {
          vi.unstubAllEnvs();
        }
      });

      it('percobaan gagal satu email tidak mengunci email lain (401)', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        try {
          const stamp = Date.now();
          for (let i = 0; i < 6; i++) {
            await postAuth('/api/v1/login', {
              email: `rl-a-${stamp}@example.com`,
              password: 'WrongPassword123!',
            });
          }
          const other = await postAuth('/api/v1/login', {
            email: `rl-b-${stamp}@example.com`,
            password: 'WrongPassword123!',
          });
          expect(other.status).toBe(401);
        } finally {
          vi.unstubAllEnvs();
        }
      });
  });

  describe('POST /refresh', () => {
    let refreshToken: string;
    let userId: string;

    beforeAll(async () => {
      const user = await db.user.findUnique({ where: { email: TEST_USER_EMAIL } });
      expect(user).toBeTruthy();
      userId = user!.id;
      const res = await login(TEST_USER_EMAIL, TEST_PASSWORD);
      expect(res.status).toBe(200);
      const body = res.body as { accessToken: string; refreshToken: string };
      refreshToken = body.refreshToken;
    });

    it('mengembalikan token baru saat refresh dan mencabut lama (200)', async () => {
      const before = await db.refreshToken.count({
        where: { userId, revokedAt: null },
      });
      const res = await postAuth('/api/v1/refresh', { refreshToken });
      expect(res.status).toBe(200);
      const body = res.body as { accessToken: string; refreshToken: string };
      expect(body.accessToken).toBeTruthy();
      expect(body.refreshToken).toBeTruthy();

      // Rotasi: token lama dicabut, tepat satu token baru tetap aktif.
      const after = await db.refreshToken.count({
        where: { userId, revokedAt: null },
      });
      expect(after).toBe(before);
      const stored = await db.refreshToken.findFirst({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      expect(stored).toBeTruthy();
      expect(await verifyPassword(stored!.tokenHash, body.refreshToken)).toBe(true);
      refreshToken = body.refreshToken;
    });

    it('menolak token yang sudah dicabut setelah rotasi (401)', async () => {
      // Jeda agar JWT baru ditandatangani di detik yang berbeda dari token lama.
      await new Promise((r) => setTimeout(r, 1200));
      const current = refreshToken;
      const currentRow = await db.refreshToken.findFirst({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      expect(currentRow).toBeTruthy();

      const res = await postAuth('/api/v1/refresh', { refreshToken: current });
      expect(res.status).toBe(200);

      // Token lama harus dicabut di database.
      const revoked = await db.refreshToken.findUnique({ where: { id: currentRow!.id } });
      expect(revoked!.revokedAt).toBeTruthy();

      // Token lama tidak dapat digunakan untuk refresh lagi.
      const res2 = await postAuth('/api/v1/refresh', { refreshToken: current });
      expect(res2.status).toBe(401);
      expect((res2.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');
    });

    it('menolak refresh token palsu (401)', async () => {
      const res = await postAuth('/api/v1/refresh', { refreshToken: 'palsu.token.invalid' });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /logout', () => {

    it('mencabut refresh token sehingga tidak bisa refresh lagi (200)', async () => {
      const res = await login(TEST_USER_EMAIL, TEST_PASSWORD);
      expect(res.status).toBe(200);
      const { refreshToken } = res.body as { refreshToken: string };

      const logoutRes = await postAuth('/api/v1/logout', { refreshToken });
      expect(logoutRes.status).toBe(200);

      const res2 = await postAuth('/api/v1/refresh', { refreshToken });
      expect(res2.status).toBe(401);
    });
  });

  describe('GET /me', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await getAuth('/api/v1/me');
      expect(res.status).toBe(401);
    });

    it('menolak token tidak valid (401)', async () => {
      const res = await getAuth('/api/v1/me', 'tidak-valid.token');
      expect(res.status).toBe(401);
    });

    it('mengembalikan profil user tanpa passwordHash (200)', async () => {
      const res = await login(TEST_USER_EMAIL, TEST_PASSWORD);
      expect(res.status).toBe(200);
      const { accessToken } = res.body as { accessToken: string };

      const me = await getAuth('/api/v1/me', accessToken);
      expect(me.status).toBe(200);
      const body = me.body as { email: string; role: string; passwordHash?: unknown };
      expect(body.email).toBe(TEST_USER_EMAIL);
      expect(body.role).toBe('USER');
      expect(body.passwordHash).toBeUndefined();
    });
  });

  describe('RBAC (requireAuth + requireRole)', () => {
    let adminAccessToken: string;

    beforeAll(async () => {
      const res = await login(TEST_ADMIN_EMAIL, TEST_PASSWORD);
      expect(res.status).toBe(200);
      adminAccessToken = (res.body as { accessToken: string }).accessToken;
    });

    it('USER tidak boleh mengakses endpoint admin (403)', async () => {
      const userRes = await login(TEST_USER_EMAIL, TEST_PASSWORD);
      const token = (userRes.body as { accessToken: string }).accessToken;
      const res = await getAuth('/api/v1/admin-check', token);
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('ADMIN boleh mengakses endpoint admin (200)', async () => {
      const res = await getAuth('/api/v1/admin-check', adminAccessToken);
      expect(res.status).toBe(200);
      expect((res.body as { ok: boolean }).ok).toBe(true);
    });

    it('tanpa autentikasi ditolak (401)', async () => {
      const res = await getAuth('/api/v1/admin-check');
      expect(res.status).toBe(401);
    });
  });
});

