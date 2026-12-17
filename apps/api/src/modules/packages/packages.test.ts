import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'packages-test-admin@example.com';
const USER_EMAIL = 'packages-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.packageItem.deleteMany({});
  await db.packageDay.deleteMany({});
  await db.weeklyPackage.deleteMany({
    where: { name: { contains: 'test-package' } },
  });
  await db.auditLog.deleteMany({
    where: { entityType: 'WeeklyPackage' },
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

async function postAuth(
  path: string,
  body: unknown,
  headers?: Record<string, string>,
) {
  return request('POST', path, body, headers);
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

async function deleteAuth(
  path: string,
  accessToken?: string,
) {
  const h: Record<string, string> = {};
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return request('DELETE', path, undefined, { ...h });
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

describe('Packages (M3)', () => {
  let adminAccessToken: string;
  let userAccessToken: string;
  let createdPackageId: string;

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

  describe('POST /admin/packages (create)', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await postAuth('/api/v1/admin/packages', {
        name: 'Paket Test',
        price: 100000,
        weekStart: '2026-12-07T00:00:00Z',
        weekEnd: '2026-12-13T23:59:59Z',
        packageDays: [
          {
            dayOfWeek: 1,
            menuName: 'Menu Senin',
            packageItems: [{ menuItemName: 'Nasi', itemPrice: 10000 }],
          },
        ],
      });
      expect(res.status).toBe(401);
    });

    it('menolak role USER (403)', async () => {
      const res = await postAuth(
        '/api/v1/admin/packages',
        {
          name: 'Paket Test',
          price: 100000,
          weekStart: '2026-12-07T00:00:00Z',
          weekEnd: '2026-12-13T23:59:59Z',
          packageDays: [
            {
              dayOfWeek: 1,
              menuName: 'Menu Senin',
              packageItems: [{ menuItemName: 'Nasi', itemPrice: 10000 }],
            },
          ],
        },
        { Authorization: `Bearer ${userAccessToken}` },
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'FORBIDDEN',
      );
    });

    it('menolak body tidak valid (400)', async () => {
      const res = await postAuth(
        '/api/v1/admin/packages',
        { name: '', price: -100 },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('membuat package baru dengan ADMIN (201)', async () => {
      const res = await postAuth(
        '/api/v1/admin/packages',
        {
          name: 'test-package-sehat',
          description: 'Paket sehat untuk testing',
          price: 150000,
          isPublished: false,
          weekStart: '2026-12-07T00:00:00Z',
          weekEnd: '2026-12-13T23:59:59Z',
          deliveryDays: 3,
          packageDays: [
            {
              dayOfWeek: 1,
              mealSlot: 'LUNCH',
              price: 45000,
              menuName: 'Menu Senin',
              description: 'Menu hari Senin',
              dailyQuota: 50,
              packageItems: [
                { menuItemName: 'Nasi putih', itemPrice: 10000 },
                { menuItemName: 'Ayam panggang', itemPrice: 25000 },
              ],
            },
            {
              dayOfWeek: 2,
              mealSlot: 'LUNCH',
              price: 40000,
              menuName: 'Menu Selasa',
              packageItems: [{ menuItemName: 'Nasi putih', itemPrice: 10000 }],
            },
          ],
        },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        id: string;
        name: string;
        price: number;
        isPublished: boolean;
        packageDays: Array<{ id: string; packageItems: Array<{ id: string }> }>;
      };
      expect(body.name).toBe('test-package-sehat');
      expect(body.price).toBe(150000);
      expect(body.isPublished).toBe(false);
      expect(body.packageDays.length).toBe(2);
      expect(body.packageDays[0].packageItems.length).toBe(2);
      createdPackageId = body.id;

      const logs = await db.auditLog.findMany({
        where: { entityType: 'WeeklyPackage', entityId: body.id },
      });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].action).toBe('CREATE');
    });
  });

  describe('GET /admin/packages (list)', () => {
    it('mengembalikan semua package untuk ADMIN (200)', async () => {
      const res = await getAuth('/api/v1/admin/packages', adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string; isPublished: boolean }>;
      expect(Array.isArray(body)).toBe(true);
    });

    it('menolak role USER (403)', async () => {
      const res = await getAuth('/api/v1/admin/packages', userAccessToken);
      expect(res.status).toBe(403);
    });
  });

  describe('GET /admin/packages/:id (detail)', () => {
    it('mengembalikan detail package untuk ADMIN (200)', async () => {
      const res = await getAuth(
        `/api/v1/admin/packages/${createdPackageId}`,
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; name: string };
      expect(body.id).toBe(createdPackageId);
      expect(body.name).toBe('test-package-sehat');
    });

    it('menolak package yang tidak ada (404)', async () => {
      const res = await getAuth(
        '/api/v1/admin/packages/non-existent-id',
        adminAccessToken,
      );
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /admin/packages/:id (update)', () => {
    it('mengupdate package dengan ADMIN (200)', async () => {
      const res = await patchAuth(
        `/api/v1/admin/packages/${createdPackageId}`,
        { name: 'test-package-sehat-updated', price: 200000 },
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { name: string; price: number };
      expect(body.name).toBe('test-package-sehat-updated');
      expect(body.price).toBe(200000);

      const logs = await db.auditLog.findMany({
        where: {
          entityType: 'WeeklyPackage',
          entityId: createdPackageId,
          action: 'UPDATE',
        },
      });
      expect(logs.length).toBeGreaterThan(0);
    });

    it('menolak role USER (403)', async () => {
      const res = await patchAuth(
        `/api/v1/admin/packages/${createdPackageId}`,
        { name: 'hack' },
        userAccessToken,
      );
      expect(res.status).toBe(403);
    });
  });

  describe('PATCH /admin/packages/:id/publish', () => {
    it('publish package dengan ADMIN (200)', async () => {
      const res = await patchAuth(
        `/api/v1/admin/packages/${createdPackageId}/publish`,
        {},
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { isPublished: boolean };
      expect(body.isPublished).toBe(true);

      const logs = await db.auditLog.findMany({
        where: {
          entityType: 'WeeklyPackage',
          entityId: createdPackageId,
          action: 'PUBLISH',
        },
      });
      expect(logs.length).toBeGreaterThan(0);
    });
  });

  describe('PATCH /admin/packages/:id/unpublish', () => {
    it('unpublish package dengan ADMIN (200)', async () => {
      const res = await patchAuth(
        `/api/v1/admin/packages/${createdPackageId}/unpublish`,
        {},
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { isPublished: boolean };
      expect(body.isPublished).toBe(false);

      const logs = await db.auditLog.findMany({
        where: {
          entityType: 'WeeklyPackage',
          entityId: createdPackageId,
          action: 'UNPUBLISH',
        },
      });
      expect(logs.length).toBeGreaterThan(0);
    });
  });

  describe('GET /packages (USER: hanya published)', () => {
    it('tidak mengembalikan package unpublished untuk USER (200)', async () => {
      const res = await getAuth('/api/v1/packages', userAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string; isPublished: boolean }>;
      expect(Array.isArray(body)).toBe(true);
      for (const p of body) {
        expect(p.isPublished).toBe(true);
      }
    });

    it('mengembalikan package unpublished untuk ADMIN (200)', async () => {
      const res = await getAuth('/api/v1/admin/packages', adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string; isPublished: boolean }>;
      const found = body.find((p) => p.id === createdPackageId);
      expect(found).toBeTruthy();
      expect(found!.isPublished).toBe(false);
    });
  });

  describe('DELETE /admin/packages/:id', () => {
    it('menghapus package dengan ADMIN (200)', async () => {
      const res = await deleteAuth(
        `/api/v1/admin/packages/${createdPackageId}`,
        adminAccessToken,
      );
      expect(res.status).toBe(200);

      const res2 = await getAuth(
        `/api/v1/admin/packages/${createdPackageId}`,
        adminAccessToken,
      );
      expect(res2.status).toBe(404);

      const logs = await db.auditLog.findMany({
        where: {
          entityType: 'WeeklyPackage',
          entityId: createdPackageId,
          action: 'DELETE',
        },
      });
      expect(logs.length).toBeGreaterThan(0);
    });

    it('menolak role USER (403)', async () => {
      const res = await deleteAuth(
        '/api/v1/admin/packages/some-id',
        userAccessToken,
      );
      expect(res.status).toBe(403);
    });
  });

  describe('GET /public/menu-today', () => {
    it('mengembalikan menu hari ini dan jadwal Senin-Sabtu tanpa perlu auth', async () => {
      const { app } = await import('../../index');
      const res = await app.request('http://localhost/api/v1/public/menu-today');
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        packageId: string | null;
        packageName: string | null;
        todayDayOfWeek: number;
        lunch: unknown;
        dinner: unknown;
        weeklyDays: Array<{ dayOfWeek: number; lunchMenu: string | null; dinnerMenu: string | null }>;
      };
      expect(body.todayDayOfWeek).toBeGreaterThanOrEqual(1);
      expect(body.todayDayOfWeek).toBeLessThanOrEqual(6);
      expect(body).toHaveProperty('lunch');
      expect(body).toHaveProperty('dinner');
      expect(Array.isArray(body.weeklyDays)).toBe(true);
    });
  });
});