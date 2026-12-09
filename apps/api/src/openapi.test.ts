import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { PrismaClient } from '@lokala/db';
import { PackageResponseSchema } from '@lokala/shared';
import { ErrorResponseSchema } from './lib/openapi';
import { AuthTokenWithUserResponseSchema } from './modules/auth/auth.route';
import { PackageDetailResponseSchema } from './modules/packages/packages.route';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'openapi-test-admin@example.com';
const USER_EMAIL = 'openapi-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

type OpenAPIDoc = {
  openapi: string;
  info: { title: string; version: string };
  components?: {
    securitySchemes?: Record<string, { type?: string; scheme?: string; bearerFormat?: string }>;
  };
  paths: Record<
    string,
    Record<
      string,
      {
        description?: string;
        responses?: Record<string, unknown>;
      }
    >
  >;
};

async function cleanup(): Promise<void> {
  for (const email of [ADMIN_EMAIL, USER_EMAIL]) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.weeklyPackage.deleteMany({
    where: { name: { startsWith: 'openapi-test-' } },
  });
  await db.auditLog.deleteMany({
    where: { entityType: 'WeeklyPackage' },
  });
}

async function rawRequest(
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; contentType: string; text: string; json: unknown }> {
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: options.headers,
      body: options.body,
    }),
  );
  const contentType = res.headers.get('content-type') ?? '';
  const text = await res.text();
  let json: unknown = null;
  if (contentType.includes('application/json')) {
    json = JSON.parse(text);
  }
  return { status: res.status, contentType, text, json };
}

describe('OpenAPI-1 (health, auth, packages)', () => {
  let adminToken = '';
  let userToken = '';
  let createdPackageId = '';
  let createdDayId = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('./index');
    app = mod.app;

    await cleanup();

    const { hashPassword } = await import('./lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' },
    });
    await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER' },
    });
  });

  afterAll(async () => {
    await cleanup();
    await db.$disconnect();
  });

  it('GET /openapi.json mengembalikan spec 3.0 lengkap untuk health (1), auth (6), dan packages (11)', async () => {
    const res = await rawRequest('GET', '/openapi.json');
    expect(res.status).toBe(200);
    expect(res.contentType).toContain('application/json');

    const doc = res.json as OpenAPIDoc;
    expect(doc.openapi).toBe('3.0.0');
    expect(doc.components?.securitySchemes?.bearerAuth).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });

    const expectedPaths: Record<string, string[]> = {
      '/health': ['get'],
      '/api/v1/register': ['post'],
      '/api/v1/login': ['post'],
      '/api/v1/refresh': ['post'],
      '/api/v1/logout': ['post'],
      '/api/v1/me': ['get'],
      '/api/v1/admin-check': ['get'],
      '/api/v1/packages': ['get'],
      '/api/v1/admin/packages': ['get', 'post'],
      '/api/v1/admin/packages/{id}': ['get', 'patch', 'delete'],
      '/api/v1/admin/packages/{id}/publish': ['patch'],
      '/api/v1/admin/packages/{id}/unpublish': ['patch'],
      '/api/v1/admin/packages/{id}/days': ['post'],
      '/api/v1/admin/packages/{id}/days/{dayId}': ['patch', 'delete'],
    };

    const actualPathKeys = Object.keys(doc.paths).sort();
    expect(actualPathKeys).toEqual(Object.keys(expectedPaths).sort());

    let operationCount = 0;
    for (const [path, methods] of Object.entries(expectedPaths)) {
      const pathItem = doc.paths[path];
      expect(pathItem).toBeTruthy();
      const actualMethods = Object.keys(pathItem).sort();
      expect(actualMethods).toEqual([...methods].sort());
      operationCount += actualMethods.length;
    }
    expect(operationCount).toBe(1 + 6 + 11);

    const adminCheck = doc.paths['/api/v1/admin-check']?.get;
    expect(adminCheck?.description).toContain('pengujian');
    expect(Object.keys(adminCheck?.responses ?? {}).sort()).toEqual(['200', '401', '403']);
  });

  it('respons nyata /login, /admin/packages, dan /packages lolos safeParse skema OpenAPI yang didaftarkan', async () => {
    const adminLogin = await rawRequest('POST', '/api/v1/login', {
      headers: {
        'Content-Type': 'application/json',
        'x-rate-limit-key': `openapi-admin-${Date.now()}`,
      },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: TEST_PASSWORD }),
    });
    expect(adminLogin.status).toBe(200);
    const parsedLogin = AuthTokenWithUserResponseSchema.safeParse(adminLogin.json);
    expect(parsedLogin.success).toBe(true);
    if (!parsedLogin.success) return;
    adminToken = parsedLogin.data.accessToken;

    const userLogin = await rawRequest('POST', '/api/v1/login', {
      headers: {
        'Content-Type': 'application/json',
        'x-rate-limit-key': `openapi-user-${Date.now()}`,
      },
      body: JSON.stringify({ email: USER_EMAIL, password: TEST_PASSWORD }),
    });
    expect(userLogin.status).toBe(200);
    const parsedUserLogin = AuthTokenWithUserResponseSchema.safeParse(userLogin.json);
    expect(parsedUserLogin.success).toBe(true);
    if (!parsedUserLogin.success) return;
    userToken = parsedUserLogin.data.accessToken;

    const createPkg = await rawRequest('POST', '/api/v1/admin/packages', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: 'openapi-test-paket',
        description: 'Paket uji validasi skema',
        price: 120000,
        isPublished: true,
        weekStart: '2026-12-07T00:00:00Z',
        weekEnd: '2026-12-13T23:59:59Z',
        deliveryDays: 6,
        packageDays: [
          {
            dayOfWeek: 1,
            mealSlot: 'LUNCH',
            price: 45000,
            menuName: 'Menu Senin',
            packageItems: [{ menuItemName: 'Nasi', itemPrice: 10000 }],
          },
        ],
      }),
    });
    expect(createPkg.status).toBe(201);
    const parsedCreate = PackageDetailResponseSchema.safeParse(createPkg.json);
    expect(parsedCreate.success).toBe(true);
    if (!parsedCreate.success) return;
    createdPackageId = parsedCreate.data.id;
    createdDayId = parsedCreate.data.packageDays[0]?.id ?? '';

    const adminList = await rawRequest('GET', '/api/v1/admin/packages', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminList.status).toBe(200);
    expect(z.array(PackageDetailResponseSchema).safeParse(adminList.json).success).toBe(true);

    const userList = await rawRequest('GET', '/api/v1/packages', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(userList.status).toBe(200);
    expect(z.array(PackageDetailResponseSchema).safeParse(userList.json).success).toBe(true);

    const publishRes = await rawRequest(
      'PATCH',
      `/api/v1/admin/packages/${createdPackageId}/publish`,
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: '{}',
      },
    );
    expect(publishRes.status).toBe(200);
    expect(PackageResponseSchema.safeParse(publishRes.json).success).toBe(true);

    const notFoundRes = await rawRequest('GET', '/api/v1/admin/packages/tidak-ada', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(notFoundRes.status).toBe(404);
    expect(ErrorResponseSchema.safeParse(notFoundRes.json).success).toBe(true);
  });

  it('menolak body kosong, bukan JSON, dan JSON rusak dengan 400 VALIDATION_ERROR di endpoint terkonversi', async () => {
    const postTargets: Array<{ method: string; path: string; auth?: boolean }> = [
      { method: 'POST', path: '/api/v1/register' },
      { method: 'POST', path: '/api/v1/login' },
      { method: 'POST', path: '/api/v1/refresh' },
      { method: 'POST', path: '/api/v1/logout' },
      { method: 'POST', path: '/api/v1/admin/packages', auth: true },
      { method: 'POST', path: `/api/v1/admin/packages/${createdPackageId}/days`, auth: true },
    ];

    const patchTargets: Array<{ method: string; path: string; auth?: boolean }> = [
      { method: 'PATCH', path: `/api/v1/admin/packages/${createdPackageId}`, auth: true },
      {
        method: 'PATCH',
        path: `/api/v1/admin/packages/${createdPackageId}/days/${createdDayId}`,
        auth: true,
      },
    ];

    const jsonBadPayloads: Array<{
      label: string;
      headers: Record<string, string>;
      body?: string;
    }> = [
      { label: 'body kosong dengan Content-Type json', headers: { 'Content-Type': 'application/json' }, body: '' },
      { label: 'bukan JSON dengan Content-Type json', headers: { 'Content-Type': 'application/json' }, body: 'bukan-json' },
      { label: 'JSON rusak', headers: { 'Content-Type': 'application/json' }, body: '{rusak' },
    ];

    const postOnlyPayloads: Array<{
      label: string;
      headers: Record<string, string>;
      body?: string;
    }> = [
      ...jsonBadPayloads,
      { label: 'tanpa body dan tanpa Content-Type', headers: {} },
      { label: 'bukan JSON (text/plain)', headers: { 'Content-Type': 'text/plain' }, body: 'bukan-json' },
    ];

    const cases = [
      ...postTargets.flatMap((target) =>
        postOnlyPayloads.map((payload) => ({ target, payload })),
      ),
      ...patchTargets.flatMap((target) =>
        jsonBadPayloads.map((payload) => ({ target, payload })),
      ),
    ];

    for (const { target, payload } of cases) {
      const headers: Record<string, string> = {
        ...payload.headers,
        'x-rate-limit-key': `openapi-bad-${Date.now()}-${Math.random()}`,
      };
      if (target.auth) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await rawRequest(target.method, target.path, {
        headers,
        body: payload.body,
      });
      expect(res.status, `${target.method} ${target.path} [${payload.label}]`).toBe(400);
      expect(res.contentType, `${target.method} ${target.path} [${payload.label}]`).toContain(
        'application/json',
      );
      const parsedErr = ErrorResponseSchema.safeParse(res.json);
      expect(parsedErr.success).toBe(true);
      if (parsedErr.success) {
        expect(parsedErr.data.error.code).toBe('VALIDATION_ERROR');
      }
    }
  });
});
