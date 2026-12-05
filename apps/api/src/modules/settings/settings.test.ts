import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'settings-test-admin@example.com';
const USER_EMAIL = 'settings-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.setting.deleteMany({
    where: { key: { contains: 'test-' } },
  });
  await db.auditLog.deleteMany({
    where: { entityType: 'Setting' },
  });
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

async function getAuth(
  path: string,
  accessToken?: string,
  headers?: Record<string, string>,
) {
  const h: Record<string, string> = {};
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return request('GET', path, undefined, { ...headers, ...h });
}

async function patchAuth(
  path: string,
  body: unknown,
  accessToken?: string,
) {
  const h: Record<string, string> = {};
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return request('PATCH', path, body, { ...h });
}

async function login(email: string, password: string) {
  return request('POST', '/api/v1/login', { email, password });
}

describe('Settings (M3)', () => {
  let adminAccessToken: string;
  let userAccessToken: string;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([ADMIN_EMAIL, USER_EMAIL]);

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' },
    });
    await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER' },
    });

    const adminRes = await login(ADMIN_EMAIL, TEST_PASSWORD);
    expect(adminRes.status).toBe(200);
    adminAccessToken = (adminRes.body as { accessToken: string }).accessToken;

    const userRes = await login(USER_EMAIL, TEST_PASSWORD);
    expect(userRes.status).toBe(200);
    userAccessToken = (userRes.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await cleanupEmails([ADMIN_EMAIL, USER_EMAIL]);
    await db.$disconnect();
  });

  describe('GET /admin/settings', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await getAuth('/api/v1/admin/settings');
      expect(res.status).toBe(401);
    });

    it('menolak role USER (403)', async () => {
      const res = await getAuth('/api/v1/admin/settings', userAccessToken);
      expect(res.status).toBe(403);
    });

    it('mengembalikan semua setting untuk ADMIN (200)', async () => {
      const res = await getAuth('/api/v1/admin/settings', adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Record<string, unknown>;
      expect(typeof body).toBe('object');
    });
  });

  describe('PATCH /admin/settings', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await patchAuth('/api/v1/admin/settings', {
        'test-cut_off_time': { hour: 12, minute: 0 },
      });
      expect(res.status).toBe(401);
    });

    it('menolak role USER (403)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { 'test-cut_off_time': { hour: 12, minute: 0 } },
        userAccessToken,
      );
      expect(res.status).toBe(403);
    });

    it('update setting dengan ADMIN (200)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          'test-cut_off_time': { hour: 12, minute: 0, timezone: 'Asia/Jakarta' },
        },
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as Array<{ key: string; value: unknown }>;
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBe(1);
      expect(body[0].key).toBe('test-cut_off_time');

      const logs = await db.auditLog.findMany({
        where: {
          entityType: 'Setting',
          action: 'SETTINGS_UPDATE',
        },
      });
      expect(logs.length).toBeGreaterThan(0);
    });

    it('update banyak setting sekaligus dengan ADMIN (200)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          'test-cancellation_window_hours': 24,
          'test-default_courier_capacity': 30,
          'test-zone_sector_count': 8,
        },
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as Array<{ key: string; value: unknown }>;
      expect(body.length).toBe(3);
    });
  });
});