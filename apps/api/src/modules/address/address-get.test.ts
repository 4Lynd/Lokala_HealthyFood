import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { AddressResponseSchema } from '@lokala/shared';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };
let signAccessToken: (user: {
  id: string;
  email: string;
  role: string;
}) => Promise<{ token: string; expiresIn: number }>;

const USER_EMAIL = 'address-get-user@example.com';
const ADMIN_EMAIL = 'address-get-admin@example.com';
const TEST_PASSWORD = 'TestPassword123!';

async function cleanup(): Promise<void> {
  const emails = [USER_EMAIL, ADMIN_EMAIL];
  await db.address.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.refreshToken.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.user.deleteMany({ where: { email: { in: emails } } });
}

describe('GET /me/address', () => {
  let userToken = '';
  let adminToken = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;
    const authLib = await import('../../lib/auth');
    signAccessToken = authLib.signAccessToken;

    await cleanup();

    const passwordHash = await authLib.hashPassword(TEST_PASSWORD);
    const user = await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER' },
      select: { id: true },
    });
    const admin = await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' },
      select: { id: true },
    });

    userToken = (
      await signAccessToken({ id: user.id, email: USER_EMAIL, role: 'USER' })
    ).token;
    adminToken = (
      await signAccessToken({ id: admin.id, email: ADMIN_EMAIL, role: 'ADMIN' })
    ).token;
  });

  afterAll(async () => {
    await cleanup();
    await db.$disconnect();
  });

  it('menolak tanpa token (401)', async () => {
    const res = await app.fetch(new Request('http://localhost/api/v1/me/address'));
    expect(res.status).toBe(401);
  });

  it('menolak peran selain USER (403)', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('mengembalikan 404 bila alamat belum pernah disimpan', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        headers: { Authorization: `Bearer ${userToken}` },
      }),
    );
    expect(res.status).toBe(404);
  });

  it('mengembalikan alamat milik user sendiri sesudah PUT /me/address (200)', async () => {
    const putRes = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          label: 'Rumah Solo',
          street: 'Jl. Slamet Riyadi No. 99',
          city: 'Surakarta',
          postalCode: '57141',
        }),
      }),
    );
    expect(putRes.status).toBe(200);

    const getRes = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        headers: { Authorization: `Bearer ${userToken}` },
      }),
    );
    expect(getRes.status).toBe(200);
    const parsed = AddressResponseSchema.safeParse(await getRes.json());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.label).toBe('Rumah Solo');
    expect(parsed.data.city).toBe('Surakarta');
  });

  it('menyimpan titik koordinat pin Google Maps dan sanitasi catatan patokan alamat (200)', async () => {
    const putRes = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          label: 'Rumah Laweyan',
          street: 'Jl. Dr. Rajiman No. 250',
          city: 'Surakarta',
          postalCode: '57148',
          note: '  <b>Rumah pagar hijau</b>, pohon mangga <script>alert(1)</script> ',
          latitude: -7.568123,
          longitude: 110.803456,
        }),
      }),
    );
    expect(putRes.status).toBe(200);
    const parsed = AddressResponseSchema.safeParse(await putRes.json());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.latitude).toBeCloseTo(-7.568123, 6);
    expect(parsed.data.longitude).toBeCloseTo(110.803456, 6);
    expect(parsed.data.note).toBe('Rumah pagar hijau, pohon mangga');
  });

  it('menolak koordinat tidak berpasangan atau di luar batas bumi (400)', async () => {
    const unpairedRes = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          label: 'Rumah',
          street: 'Jl. Slamet Riyadi No. 10',
          city: 'Surakarta',
          postalCode: '57141',
          latitude: -7.5666,
        }),
      }),
    );
    expect(unpairedRes.status).toBe(400);

    const outOfBoundsRes = await app.fetch(
      new Request('http://localhost/api/v1/me/address', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          label: 'Rumah',
          street: 'Jl. Slamet Riyadi No. 10',
          city: 'Surakarta',
          postalCode: '57141',
          latitude: -95,
          longitude: 110.82,
        }),
      }),
    );
    expect(outOfBoundsRes.status).toBe(400);
  });
});
