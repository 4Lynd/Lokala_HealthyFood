import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const USER_EMAIL = 'address-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.address.deleteMany({});
  await db.auditLog.deleteMany({});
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

async function putAuth(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return request('PUT', path, body, headers);
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

describe('Address (M4)', () => {
  let userAccessToken: string;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([USER_EMAIL]);

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER' },
    });

    const userRes = await login(USER_EMAIL, TEST_PASSWORD);
    expect(userRes.status).toBe(200);
    userAccessToken = (userRes.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await cleanupEmails([USER_EMAIL]);
    await db.$disconnect();
  });

  describe('PUT /me/address', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await putAuth('/api/v1/me/address', {
        label: 'Rumah',
        street: 'Jl. Contoh No. 1',
        city: 'Jakarta',
        postalCode: '10110',
      });
      expect(res.status).toBe(401);
    });

    it('menolak body tidak valid (400)', async () => {
      const res = await putAuth(
        '/api/v1/me/address',
        { label: '', street: '', city: '', postalCode: '' },
        { Authorization: `Bearer ${userAccessToken}` },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('simpan alamat dengan lat/lng dari geocoding (200)', async () => {
      const res = await putAuth(
        '/api/v1/me/address',
        {
          label: 'Rumah',
          street: 'Jl. Contoh No. 1',
          city: 'Jakarta',
          postalCode: '10110',
        },
        { Authorization: `Bearer ${userAccessToken}` },
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        id: string;
        label: string;
        latitude: number;
        longitude: number;
        isDefault: boolean;
      };
      expect(body.label).toBe('Rumah');
      expect(body.isDefault).toBe(true);
      // Koordinat dari MockGeocoding: Jakarta pusat (±0.01 derajat dari -6.2, 106.8).
      expect(typeof body.latitude).toBe('number');
      expect(typeof body.longitude).toBe('number');
      expect(body.latitude).toBeGreaterThan(-6.21);
      expect(body.latitude).toBeLessThan(-6.19);
      expect(body.longitude).toBeGreaterThan(106.79);
      expect(body.longitude).toBeLessThan(106.81);

      // Verifikasi disimpan ke DB.
      const saved = await db.address.findUnique({ where: { id: body.id } });
      expect(saved).not.toBeNull();
      expect(saved!.latitude).toBe(body.latitude);
      expect(saved!.longitude).toBe(body.longitude);
    });

    it('update alamat default yang sudah ada (200, tidak duplikasi)', async () => {
      const res = await putAuth(
        '/api/v1/me/address',
        {
          label: 'Kantor',
          street: 'Jl. Contoh No. 2',
          city: 'Jakarta Selatan',
          postalCode: '12110',
        },
        { Authorization: `Bearer ${userAccessToken}` },
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; label: string; isDefault: boolean };
      expect(body.label).toBe('Kantor');
      expect(body.isDefault).toBe(true);

      // Hanya satu alamat default untuk user ini.
      const count = await db.address.count({
        where: { user: { email: USER_EMAIL }, isDefault: true },
      });
      expect(count).toBe(1);
    });

    it('di NODE_ENV=production tanpa latitude/longitude ditolak 400, dengan pin peta sukses 200', async () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const missingCoordsRes = await putAuth(
          '/api/v1/me/address',
          {
            label: 'Rumah',
            street: 'Jl. Slamet Riyadi No. 1',
            city: 'Surakarta',
            postalCode: '57141',
          },
          { Authorization: `Bearer ${userAccessToken}` },
        );
        expect(missingCoordsRes.status).toBe(400);
        expect((missingCoordsRes.body as { error: { code: string } }).error.code).toBe(
          'VALIDATION_ERROR',
        );

        const withPinRes = await putAuth(
          '/api/v1/me/address',
          {
            label: 'Rumah',
            street: 'Jl. Slamet Riyadi No. 1',
            city: 'Surakarta',
            postalCode: '57141',
            latitude: -7.5685,
            longitude: 110.8214,
          },
          { Authorization: `Bearer ${userAccessToken}` },
        );
        expect(withPinRes.status).toBe(200);
        const body = withPinRes.body as { latitude: number; longitude: number };
        expect(body.latitude).toBe(-7.5685);
        expect(body.longitude).toBe(110.8214);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });
});