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

  describe('Setting ongkir', () => {
    const DELIVERY_KEYS = [
      'free_delivery_radius_km',
      'delivery_fee_per_km',
      'max_delivery_radius_km',
    ];

    async function removeDeliverySettings(): Promise<void> {
      await db.setting.deleteMany({ where: { key: { in: DELIVERY_KEYS } } });
    }

    beforeAll(async () => {
      await removeDeliverySettings();
    });

    afterAll(async () => {
      await removeDeliverySettings();
    });

    it('GET mengembalikan 3 setting ongkir dengan nilai default (200)', async () => {
      const res = await getAuth('/api/v1/admin/settings', adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Record<string, unknown>;
      expect(body['free_delivery_radius_km']).toBe(10);
      expect(body['delivery_fee_per_km']).toBe(0);
      expect(body['max_delivery_radius_km']).toBeNull();
    });

    it('ADMIN menyimpan radius & tarif (200) dan mencatat audit log', async () => {
      const auditFilter = { entityType: 'Setting', action: 'SETTINGS_UPDATE' } as const;
      const before = await db.auditLog.count({ where: auditFilter });

      const res = await patchAuth(
        '/api/v1/admin/settings',
        { free_delivery_radius_km: 12, delivery_fee_per_km: 3000 },
        adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as Array<{ key: string; value: unknown }>;
      expect(body.length).toBe(2);

      const after = await db.auditLog.count({ where: auditFilter });
      expect(after - before).toBe(2);

      const stored = await db.setting.findMany({
        where: { key: { in: ['free_delivery_radius_km', 'delivery_fee_per_km'] } },
        orderBy: { key: 'asc' },
      });
      expect(stored.length).toBe(2);
      expect(stored[0].value).toBe(3000);
      expect(stored[1].value).toBe(12);
    });

    it('menolak nilai negatif (400)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { delivery_fee_per_km: -1 },
        adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak nilai pecahan (400)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { free_delivery_radius_km: 10.5 },
        adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak nilai bukan angka (400)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { free_delivery_radius_km: '10' },
        adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('max_delivery_radius_km null berarti tanpa batas (200)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { max_delivery_radius_km: null },
        adminAccessToken,
      );
      expect(res.status).toBe(200);

      const stored = await db.setting.findUnique({
        where: { key: 'max_delivery_radius_km' },
      });
      if (!stored) throw new Error('Setting max_delivery_radius_km tidak tersimpan');
      expect(stored.value).toBeNull();

      const get = await getAuth('/api/v1/admin/settings', adminAccessToken);
      const body = get.body as Record<string, unknown>;
      expect(body['max_delivery_radius_km']).toBeNull();
    });

    it('menolak role USER untuk setting ongkir (403)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        { delivery_fee_per_km: 5000 },
        userAccessToken,
      );
      expect(res.status).toBe(403);
    });
  });

  describe('Setting jam kerja sesi', () => {
    const WINDOWS_KEY = 'meal_slot_windows';

    async function removeWindows(): Promise<void> {
      await db.setting.deleteMany({ where: { key: WINDOWS_KEY } });
    }

    beforeAll(async () => {
      await removeWindows();
    });

    afterAll(async () => {
      await removeWindows();
    });

    it('GET mengembalikan default jam kerja sesi (200)', async () => {
      const res = await getAuth('/api/v1/admin/settings', adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Record<string, unknown>;
      const windows = body[WINDOWS_KEY] as {
        LUNCH: Record<string, string>;
        DINNER: Record<string, string>;
      };
      expect(windows.LUNCH).toEqual({
        chefStart: '08:00',
        chefEnd: '10:00',
        courierStart: '10:00',
        courierEnd: '12:00',
      });
      expect(windows.DINNER).toEqual({
        chefStart: '13:00',
        chefEnd: '15:00',
        courierStart: '15:00',
        courierEnd: '18:00',
      });
    });

    it('ADMIN mengubah jam kerja sesi (200) dan tersimpan', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          [WINDOWS_KEY]: {
            LUNCH: {
              chefStart: '07:00',
              chefEnd: '09:30',
              courierStart: '09:30',
              courierEnd: '11:30',
            },
            DINNER: {
              chefStart: '13:00',
              chefEnd: '15:00',
              courierStart: '15:00',
              courierEnd: '19:00',
            },
          },
        },
        adminAccessToken,
      );
      expect(res.status).toBe(200);

      const stored = await db.setting.findUnique({ where: { key: WINDOWS_KEY } });
      if (!stored) throw new Error('Setting jam kerja sesi tidak tersimpan');
      const value = stored.value as {
        LUNCH: { chefStart: string };
        DINNER: { courierEnd: string };
      };
      expect(value.LUNCH.chefStart).toBe('07:00');
      expect(value.DINNER.courierEnd).toBe('19:00');
    });

    it('menolak jam dengan format salah (400)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          [WINDOWS_KEY]: {
            LUNCH: {
              chefStart: '25:00',
              chefEnd: '10:00',
              courierStart: '10:00',
              courierEnd: '12:00',
            },
            DINNER: {
              chefStart: '13:00',
              chefEnd: '15:00',
              courierStart: '15:00',
              courierEnd: '18:00',
            },
          },
        },
        adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak urutan jam terbalik: kurir mulai sebelum masak selesai (400)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          [WINDOWS_KEY]: {
            LUNCH: {
              chefStart: '08:00',
              chefEnd: '16:00',
              courierStart: '15:00',
              courierEnd: '18:00',
            },
            DINNER: {
              chefStart: '13:00',
              chefEnd: '15:00',
              courierStart: '15:00',
              courierEnd: '18:00',
            },
          },
        },
        adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak role USER untuk jam kerja sesi (403)', async () => {
      const res = await patchAuth(
        '/api/v1/admin/settings',
        {
          [WINDOWS_KEY]: {
            LUNCH: {
              chefStart: '08:00',
              chefEnd: '10:00',
              courierStart: '10:00',
              courierEnd: '12:00',
            },
            DINNER: {
              chefStart: '13:00',
              chefEnd: '15:00',
              courierStart: '15:00',
              courierEnd: '18:00',
            },
          },
        },
        userAccessToken,
      );
      expect(res.status).toBe(403);
    });
  });

  describe('Setting dapur (depot), kapasitas kurir, sektor & POST /admin/settings/delivery-quote', () => {
    const QUOTE_KEYS = [
      'depot',
      'free_delivery_radius_km',
      'delivery_fee_per_km',
      'max_delivery_radius_km',
      'default_courier_capacity',
      'zone_sector_count',
    ];
    let savedBackup: Array<{ key: string; existed: boolean; value: unknown }> = [];

    beforeAll(async () => {
      savedBackup = [];
      for (const key of QUOTE_KEYS) {
        const row = await db.setting.findUnique({ where: { key } });
        savedBackup.push({ key, existed: Boolean(row), value: row ? row.value : null });
      }
    });

    afterAll(async () => {
      for (const item of savedBackup) {
        if (!item.existed) {
          await db.setting.deleteMany({ where: { key: item.key } });
        } else if (item.value !== null && typeof item.value === 'object') {
          await db.setting.upsert({
            where: { key: item.key },
            create: { key: item.key, value: item.value },
            update: { value: item.value },
          });
        } else if (typeof item.value === 'number' || typeof item.value === 'string' || typeof item.value === 'boolean') {
          await db.setting.upsert({
            where: { key: item.key },
            create: { key: item.key, value: item.value },
            update: { value: item.value },
          });
        }
      }
    });

    it('menolak depot dengan koordinat di luar rentang bumi atau sektor selain 4/8 (400)', async () => {
      const badDepot = await patchAuth(
        '/api/v1/admin/settings',
        {
          depot: {
            name: 'Dapur Solo',
            address: 'Jl. Slamet Riyadi, Surakarta',
            latitude: -95,
            longitude: 110.82,
          },
        },
        adminAccessToken,
      );
      expect(badDepot.status).toBe(400);

      const badSector = await patchAuth(
        '/api/v1/admin/settings',
        { zone_sector_count: 6 },
        adminAccessToken,
      );
      expect(badSector.status).toBe(400);

      const badCap = await patchAuth(
        '/api/v1/admin/settings',
        { default_courier_capacity: 0 },
        adminAccessToken,
      );
      expect(badCap.status).toBe(400);
    });

    it('POST /admin/settings/delivery-quote menolak tanpa token (401) dan role USER (403)', async () => {
      const unauth = await request('POST', '/api/v1/admin/settings/delivery-quote', {
        latitude: -7.5666,
        longitude: 110.8282,
      });
      expect(unauth.status).toBe(401);

      const forbidden = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { latitude: -7.5666, longitude: 110.8282 },
        { Authorization: `Bearer ${userAccessToken}` },
      );
      expect(forbidden.status).toBe(403);
    });

    it('POST /admin/settings/delivery-quote mengembalikan 409 bila titik dapur belum diatur', async () => {
      await db.setting.deleteMany({ where: { key: 'depot' } });
      const res = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { latitude: -7.5666, longitude: 110.8282 },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(res.status).toBe(409);
    });

    it('menyimpan lokasi dapur Surakarta & ongkir >10 km lalu menghitung simulasi jarak lurus otomatis', async () => {
      const saveRes = await patchAuth(
        '/api/v1/admin/settings',
        {
          depot: {
            name: 'Dapur Lokala Surakarta',
            address: 'Jl. Slamet Riyadi No. 200, Surakarta',
            latitude: -7.5666,
            longitude: 110.8282,
          },
          free_delivery_radius_km: 10,
          delivery_fee_per_km: 2500,
          max_delivery_radius_km: 20,
          default_courier_capacity: 20,
          zone_sector_count: 8,
        },
        adminAccessToken,
      );
      expect(saveRes.status).toBe(200);

      const { AdminDeliveryQuoteResponseSchema } = await import('@lokala/shared');

      // 1) Titik dekat (< 10 km dari dapur) -> gratis ongkir (Rp0)
      const nearRes = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { latitude: -7.575, longitude: 110.83 },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(nearRes.status).toBe(200);
      const nearParsed = AdminDeliveryQuoteResponseSchema.safeParse(nearRes.body);
      expect(nearParsed.success).toBe(true);
      if (nearParsed.success) {
        expect(nearParsed.data.inRange).toBe(true);
        expect(nearParsed.data.distanceKm).toBeLessThanOrEqual(10);
        expect(nearParsed.data.billableExtraKm).toBe(0);
        expect(nearParsed.data.deliveryFee).toBe(0);
      }

      // 2) Titik > 10 km tetapi <= 20 km (~12.4 km ke arah timur/utara) -> kena tarif ceil(jarak - 10) * 2500
      const midRes = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { latitude: -7.455, longitude: 110.8282 },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(midRes.status).toBe(200);
      const midParsed = AdminDeliveryQuoteResponseSchema.safeParse(midRes.body);
      expect(midParsed.success).toBe(true);
      if (midParsed.success) {
        expect(midParsed.data.inRange).toBe(true);
        expect(midParsed.data.distanceKm).toBeGreaterThan(10);
        expect(midParsed.data.distanceKm).toBeLessThanOrEqual(20);
        expect(midParsed.data.billableExtraKm).toBeGreaterThan(0);
        expect(midParsed.data.deliveryFee).toBe(midParsed.data.billableExtraKm * 2500);
      }

      // 3) Titik > 20 km -> inRange: false, deliveryFee: null
      const farRes = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { latitude: -7.3, longitude: 110.8282 },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(farRes.status).toBe(200);
      const farParsed = AdminDeliveryQuoteResponseSchema.safeParse(farRes.body);
      expect(farParsed.success).toBe(true);
      if (farParsed.success) {
        expect(farParsed.data.inRange).toBe(false);
        expect(farParsed.data.deliveryFee).toBeNull();
      }

      // 4) Simulasi dari teks alamat (resolvedFromAddress: true) & tolak input kosong (400)
      const addrRes = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        { address: 'Laweyan, Surakarta' },
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(addrRes.status).toBe(200);
      const addrParsed = AdminDeliveryQuoteResponseSchema.safeParse(addrRes.body);
      expect(addrParsed.success).toBe(true);
      if (addrParsed.success) {
        expect(addrParsed.data.resolvedFromAddress).toBe(true);
      }

      const badQuote = await request(
        'POST',
        '/api/v1/admin/settings/delivery-quote',
        {},
        { Authorization: `Bearer ${adminAccessToken}` },
      );
      expect(badQuote.status).toBe(400);

      // 5) Di NODE_ENV=production tanpa latitude/longitude ditolak 400 (tidak jatuh ke MockGeocoding)
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const prodAddrRes = await request(
          'POST',
          '/api/v1/admin/settings/delivery-quote',
          { address: 'Laweyan, Surakarta' },
          { Authorization: `Bearer ${adminAccessToken}` },
        );
        expect(prodAddrRes.status).toBe(400);
        expect((prodAddrRes.body as { error: { code: string } }).error.code).toBe(
          'VALIDATION_ERROR',
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });
});