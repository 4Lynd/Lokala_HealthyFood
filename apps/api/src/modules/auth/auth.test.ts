import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };
let hashPassword: (password: string) => Promise<string>;
let verifyPassword: (hash: string, password: string) => Promise<boolean>;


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

  describe('Multi-sesi, jti, dan anti-race /refresh', () => {
    async function createIsolatedUser(prefix: string): Promise<{ id: string; email: string }> {
      const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
      registeredEmails.push(email);
      const passwordHash = await hashPassword(TEST_PASSWORD);
      const created = await db.user.create({
        data: { email, passwordHash, role: 'USER' },
        select: { id: true, email: true },
      });
      return created;
    }

    it('login di perangkat kedua tidak mencabut sesi pertama; logout hanya mencabut sesi sendiri', async () => {
      const user = await createIsolatedUser('multi-device');

      const webLogin = await login(user.email, TEST_PASSWORD);
      expect(webLogin.status).toBe(200);
      const webToken = (webLogin.body as { refreshToken: string }).refreshToken;

      const mobileLogin = await login(user.email, TEST_PASSWORD);
      expect(mobileLogin.status).toBe(200);
      const mobileToken = (mobileLogin.body as { refreshToken: string }).refreshToken;

      // Refresh di web tidak mematikan sesi mobile.
      const webRefresh = await postAuth('/api/v1/refresh', { refreshToken: webToken });
      expect(webRefresh.status).toBe(200);
      const webToken2 = (webRefresh.body as { refreshToken: string }).refreshToken;

      const mobileRefresh = await postAuth('/api/v1/refresh', { refreshToken: mobileToken });
      expect(mobileRefresh.status).toBe(200);
      const mobileToken2 = (mobileRefresh.body as { refreshToken: string }).refreshToken;

      // Logout di web hanya mencabut sesi web; mobile tetap bisa refresh.
      const webLogout = await postAuth('/api/v1/logout', { refreshToken: webToken2 });
      expect(webLogout.status).toBe(200);

      const webAfterLogout = await postAuth('/api/v1/refresh', { refreshToken: webToken2 });
      expect(webAfterLogout.status).toBe(401);

      const mobileStillValid = await postAuth('/api/v1/refresh', { refreshToken: mobileToken2 });
      expect(mobileStillValid.status).toBe(200);
    });

    it('membatasi maksimal 10 sesi aktif per user dan mencabut sesi tertua saat login ke-11', async () => {
      const user = await createIsolatedUser('max-sessions');
      const tokens: string[] = [];

      for (let i = 0; i < 11; i++) {
        const res = await login(user.email, TEST_PASSWORD);
        expect(res.status).toBe(200);
        tokens.push((res.body as { refreshToken: string }).refreshToken);
      }

      const activeCount = await db.refreshToken.count({
        where: { userId: user.id, revokedAt: null },
      });
      expect(activeCount).toBe(10);

      // Sesi ke-1 (tertua) sudah dicabut.
      const firstToken = tokens[0];
      const secondToken = tokens[1];
      const lastToken = tokens[10];
      expect(firstToken).toBeTruthy();
      expect(secondToken).toBeTruthy();
      expect(lastToken).toBeTruthy();

      const oldestRes = await postAuth('/api/v1/refresh', { refreshToken: firstToken });
      expect(oldestRes.status).toBe(401);

      // Sesi ke-2 dan ke-11 masih aktif.
      const secondRes = await postAuth('/api/v1/refresh', { refreshToken: secondToken });
      expect(secondRes.status).toBe(200);

      const latestRes = await postAuth('/api/v1/refresh', { refreshToken: lastToken });
      expect(latestRes.status).toBe(200);
    });

    it('pemakaian ulang token dalam jendela 10 detik ditolak 401 tanpa mencabut sesi lain', async () => {
      const user = await createIsolatedUser('reuse-grace');

      const loginA = await login(user.email, TEST_PASSWORD);
      const tokenA = (loginA.body as { refreshToken: string }).refreshToken;
      const loginB = await login(user.email, TEST_PASSWORD);
      const tokenB = (loginB.body as { refreshToken: string }).refreshToken;

      const rotated = await postAuth('/api/v1/refresh', { refreshToken: tokenA });
      expect(rotated.status).toBe(200);
      const tokenA2 = (rotated.body as { refreshToken: string }).refreshToken;

      // Pakai ulang tokenA segera (< 10 detik) -> 401, tetapi A2 dan B tetap aktif.
      const reuse = await postAuth('/api/v1/refresh', { refreshToken: tokenA });
      expect(reuse.status).toBe(401);

      const checkA2 = await postAuth('/api/v1/refresh', { refreshToken: tokenA2 });
      expect(checkA2.status).toBe(200);

      const checkB = await postAuth('/api/v1/refresh', { refreshToken: tokenB });
      expect(checkB.status).toBe(200);
    });

    it('pemakaian ulang token di luar jendela 10 detik mencabut seluruh sesi aktif user', async () => {
      const user = await createIsolatedUser('reuse-revoke-all');

      const loginA = await login(user.email, TEST_PASSWORD);
      const tokenA = (loginA.body as { refreshToken: string }).refreshToken;
      const loginB = await login(user.email, TEST_PASSWORD);
      const tokenB = (loginB.body as { refreshToken: string }).refreshToken;

      const { verifyRefreshToken } = await import('../../lib/auth');
      const payloadA = await verifyRefreshToken(tokenA);
      expect(payloadA).toBeTruthy();
      const jtiA = payloadA ? payloadA.jti : '';

      const rotated = await postAuth('/api/v1/refresh', { refreshToken: tokenA });
      expect(rotated.status).toBe(200);
      const tokenA2 = (rotated.body as { refreshToken: string }).refreshToken;

      // Mundurkan revokedAt tokenA menjadi 11 detik lalu (di luar jendela toleransi 10 detik).
      await db.refreshToken.update({
        where: { id: jtiA },
        data: { revokedAt: new Date(Date.now() - 11_000) },
      });

      const reuse = await postAuth('/api/v1/refresh', { refreshToken: tokenA });
      expect(reuse.status).toBe(401);

      // Semua sesi aktif user (A2 maupun B) harus ikut dicabut.
      const activeLeft = await db.refreshToken.count({
        where: { userId: user.id, revokedAt: null },
      });
      expect(activeLeft).toBe(0);

      const checkA2 = await postAuth('/api/v1/refresh', { refreshToken: tokenA2 });
      expect(checkA2.status).toBe(401);

      const checkB = await postAuth('/api/v1/refresh', { refreshToken: tokenB });
      expect(checkB.status).toBe(401);
    });

    it('menolak refresh token jika jti milik user lain atau expiresAt di DB sudah lewat', async () => {
      const userA = await createIsolatedUser('jti-owner-a');
      const userB = await createIsolatedUser('jti-owner-b');

      const loginA = await login(userA.email, TEST_PASSWORD);
      const tokenA = (loginA.body as { refreshToken: string }).refreshToken;
      const { verifyRefreshToken, signRefreshToken } = await import('../../lib/auth');
      const payloadA = await verifyRefreshToken(tokenA);
      expect(payloadA).toBeTruthy();
      const jtiA = payloadA ? payloadA.jti : '';

      // Token bertanda tangan valid untuk userB tetapi memakai jti milik userA.
      const forged = await signRefreshToken({
        id: userB.id,
        email: userB.email,
        role: 'USER',
        jti: jtiA,
      });
      const forgedRes = await postAuth('/api/v1/refresh', { refreshToken: forged.token });
      expect(forgedRes.status).toBe(401);

      // Token asli userA tetap utuh sampai kita kadaluwarsakan expiresAt-nya di DB.
      await db.refreshToken.update({
        where: { id: jtiA },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const expiredRes = await postAuth('/api/v1/refresh', { refreshToken: tokenA });
      expect(expiredRes.status).toBe(401);
    });

    it('dua permintaan /refresh bersamaan hanya meloloskan tepat satu dan token barunya valid', async () => {
      const user = await createIsolatedUser('refresh-race');
      const resLogin = await login(user.email, TEST_PASSWORD);
      expect(resLogin.status).toBe(200);
      const token = (resLogin.body as { refreshToken: string }).refreshToken;

      const [r1, r2] = await Promise.all([
        postAuth('/api/v1/refresh', { refreshToken: token }),
        postAuth('/api/v1/refresh', { refreshToken: token }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 401]);

      const winner = r1.status === 200 ? r1 : r2;
      const nextToken = (winner.body as { refreshToken: string }).refreshToken;
      expect(nextToken).toBeTruthy();

      const followUp = await postAuth('/api/v1/refresh', { refreshToken: nextToken });
      expect(followUp.status).toBe(200);
    });
  });

  describe('POST /api/v1/auth/google & PATCH /api/v1/me/profile', () => {
    it('membuat user baru via Google OAuth dengan profileCompleted=false dan hasAddress=false', async () => {
      const ts = Date.now();
      const email = `google-new-${ts}@gmail.com`;
      const res = await postAuth('/api/v1/auth/google', {
        idToken: `mock-google:${email}|sub-new-${ts}|Budi Santoso`,
      });
      expect(res.status).toBe(200);
      const body = res.body as {
        accessToken: string;
        refreshToken: string;
        user: {
          email: string;
          role: string;
          name: string | null;
          profileCompleted: boolean;
          hasAddress: boolean;
        };
      };
      expect(body.accessToken).toBeTruthy();
      expect(body.refreshToken).toBeTruthy();
      expect(body.user.email).toBe(email);
      expect(body.user.role).toBe('USER');
      expect(body.user.name).toBe('Budi Santoso');
      expect(body.user.profileCompleted).toBe(false);
      expect(body.user.hasAddress).toBe(false);

      // User Google-only tidak bisa login dengan email + password.
      const passwordLogin = await login(email, TEST_PASSWORD);
      expect(passwordLogin.status).toBe(401);
    });

    it('menautkan akun USER lama yang emailnya cocok secara otomatis', async () => {
      const ts = Date.now();
      const passwordHash = await hashPassword(TEST_PASSWORD);
      const existing = await db.user.create({
        data: { email: `google-link-${ts}@lokala.test`, passwordHash, role: 'USER' },
      });
      const res = await postAuth('/api/v1/auth/google', {
        idToken: `mock-google:${existing.email}|sub-linked-${ts}|User Terhubung`,
      });
      expect(res.status).toBe(200);
      const body = res.body as { user: { id: string; email: string } };
      expect(body.user.id).toBe(existing.id);

      const dbUser = await db.user.findUnique({ where: { id: existing.id } });
      expect(dbUser?.googleId).toBe(`sub-linked-${ts}`);
    });

    it('menolak login Google untuk akun operasional (ADMIN) dengan 403', async () => {
      const res = await postAuth('/api/v1/auth/google', {
        idToken: `mock-google:${TEST_ADMIN_EMAIL}|sub-admin-1|Admin`,
      });
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('menolak token Google tidak valid atau email belum terverifikasi dengan 401', async () => {
      const invalid = await postAuth('/api/v1/auth/google', { idToken: 'bukan-token-google' });
      expect(invalid.status).toBe(401);

      const unverified = await postAuth('/api/v1/auth/google', {
        idToken: 'mock-google:unverified@gmail.com|sub-unv|Nama|false',
      });
      expect(unverified.status).toBe(401);
    });

    it('PATCH /api/v1/me/profile menyimpan data diri dan membolehkan nomor telepon sama antar user', async () => {
      const ts = Date.now();
      const email1 = `prof1-${ts}@gmail.com`;
      const email2 = `prof2-${ts}@gmail.com`;
      const g1 = await postAuth('/api/v1/auth/google', {
        idToken: `mock-google:${email1}|sub-p1-${ts}|User Satu`,
      });
      const g2 = await postAuth('/api/v1/auth/google', {
        idToken: `mock-google:${email2}|sub-p2-${ts}|User Dua`,
      });
      const token1 = (g1.body as { accessToken: string }).accessToken;
      const token2 = (g2.body as { accessToken: string }).accessToken;

      const patchProfile = async (token: string | undefined, payload: unknown) => {
        const res = await app.fetch(
          new Request('http://localhost/api/v1/me/profile', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
          }),
        );
        return { status: res.status, body: await res.json() };
      };

      // Tanpa auth -> 401
      const noAuth = await patchProfile(undefined, {
        name: 'Ayu',
        birthDate: '1998-05-12',
        gender: 'FEMALE',
        phone: '081234567890',
      });
      expect(noAuth.status).toBe(401);

      // Admin tidak boleh pakai endpoint profil pelanggan -> 403
      const adminLogin = await login(TEST_ADMIN_EMAIL, TEST_PASSWORD);
      const adminToken = (adminLogin.body as { accessToken: string }).accessToken;
      const adminPatch = await patchProfile(adminToken, {
        name: 'Admin',
        birthDate: '1990-01-01',
        gender: 'MALE',
        phone: '081234567890',
      });
      expect(adminPatch.status).toBe(403);

      // Input tidak valid -> 400
      const badInput = await patchProfile(token1, {
        name: 'A',
        birthDate: '2099-01-01',
        gender: 'MALE',
        phone: '12345',
      });
      expect(badInput.status).toBe(400);

      // Sukses simpan profil user 1 (08...)
      const ok1 = await patchProfile(token1, {
        name: 'Siti Rahma',
        birthDate: '1997-08-17',
        gender: 'FEMALE',
        phone: '081234567890',
      });
      expect(ok1.status).toBe(200);
      const u1 = ok1.body as {
        name: string;
        birthDate: string;
        gender: string;
        phone: string;
        profileCompleted: boolean;
        hasAddress: boolean;
      };
      expect(u1.name).toBe('Siti Rahma');
      expect(u1.birthDate).toBe('1997-08-17');
      expect(u1.gender).toBe('FEMALE');
      expect(u1.phone).toBe('081234567890');
      expect(u1.profileCompleted).toBe(true);
      expect(u1.hasAddress).toBe(false);

      // User 2 memakai nomor telepon yang sama -> tetap 200 (+62...)
      const ok2 = await patchProfile(token2, {
        name: 'Budi Pratama',
        birthDate: '1995-03-21',
        gender: 'MALE',
        phone: '+6281234567890',
      });
      expect(ok2.status).toBe(200);
    });
  });
});

