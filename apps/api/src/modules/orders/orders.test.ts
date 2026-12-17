import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const USER_A_EMAIL = 'orders-test-user-a@example.com';
const USER_B_EMAIL = 'orders-test-user-b@example.com';
const TEST_PASSWORD = 'TestPassword123!';

interface TestState {
  orderAId?: string;
  seninDayId?: string;
}

const testState: TestState = {};

function expectDefined<T>(value: T | undefined | null, message: string): T {
  if (value === undefined || value === null) throw new Error(message);
  return value;
}

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.orderDay.deleteMany({});
  await db.orderNote.deleteMany({});
  await db.order.deleteMany({ where: { weeklyPackageId: { startsWith: 'orders-test-' } } });
  await db.packageItem.deleteMany({});
  await db.packageDay.deleteMany({});
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'orders-test-' } } });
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

async function postAuth(path: string, body: unknown, headers?: Record<string, string>) {
  return request('POST', path, body, headers);
}

async function getAuth(path: string, accessToken?: string, headers?: Record<string, string>) {
  const h: Record<string, string> = {};
  if (accessToken) h.Authorization = `Bearer ${accessToken}`;
  return request('GET', path, undefined, { ...headers, ...h });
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

async function setCutOff(hour: number, minute: number) {
  await db.setting.upsert({
    where: { key: 'cut_off_time' },
    update: { value: { hour, minute, timezone: 'Asia/Jakarta' } },
    create: {
      key: 'cut_off_time',
      value: { hour, minute, timezone: 'Asia/Jakarta' },
      description: 'cut-off for orders tests',
    },
  });
}

function makeWeekRange() {
  const now = Date.now();
  const weekStart = new Date(now - 60_000).toISOString();
  const weekEnd = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  return { weekStart, weekEnd };
}

// ---- Ongkir: depot + pengaturan ----
// Depot test di Jakarta (dekat koordinat MockGeocoding) supaya alamat hasil
// geocoding mock tetap di dalam radius gratis dan test lama tidak berubah.
const TEST_DEPOT_LAT = -6.2;
const TEST_DEPOT_LNG = 106.8;
// 1 derajat lintang = 6371 * π / 180 km (radius bumi pada haversineKm).
const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;

/** Lintang sebuah titik tepat di utara depot pada jarak tertentu (km). */
function latitudeAtDistanceKm(distanceKm: number): number {
  return TEST_DEPOT_LAT + distanceKm / KM_PER_DEG_LAT;
}

async function setDepot(latitude: number, longitude: number): Promise<void> {
  await db.setting.upsert({
    where: { key: 'depot' },
    update: { value: { name: 'Dapur Orders Test', latitude, longitude } },
    create: {
      key: 'depot',
      value: { name: 'Dapur Orders Test', latitude, longitude },
      description: 'Titik depot untuk test ongkir',
    },
  });
}

async function setDeliverySettings(args: {
  freeRadiusKm: number;
  feePerKm: number;
  maxRadiusKm: number | null;
}): Promise<void> {
  await db.setting.upsert({
    where: { key: 'free_delivery_radius_km' },
    update: { value: args.freeRadiusKm },
    create: {
      key: 'free_delivery_radius_km',
      value: args.freeRadiusKm,
      description: 'Radius gratis ongkir (test)',
    },
  });
  await db.setting.upsert({
    where: { key: 'delivery_fee_per_km' },
    update: { value: args.feePerKm },
    create: {
      key: 'delivery_fee_per_km',
      value: args.feePerKm,
      description: 'Tarif ongkir per km (test)',
    },
  });
  if (args.maxRadiusKm === null) {
    // Baris tidak ada = tanpa batas radius pengantaran.
    await db.setting.deleteMany({ where: { key: 'max_delivery_radius_km' } });
  } else {
    await db.setting.upsert({
      where: { key: 'max_delivery_radius_km' },
      update: { value: args.maxRadiusKm },
      create: {
        key: 'max_delivery_radius_km',
        value: args.maxRadiusKm,
        description: 'Radius maksimal pengantaran (test)',
      },
    });
  }
}

/** Geser koordinat alamat default user (untuk mengatur jarak ke depot). */
async function setDefaultAddressCoords(
  email: string,
  latitude: number,
  longitude: number,
): Promise<void> {
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error(`User ${email} tidak ditemukan`);
  await db.address.updateMany({
    where: { userId: user.id, isDefault: true },
    data: { latitude, longitude },
  });
}

describe('Orders (M4)', () => {
  let userAAccessToken: string;
  let userBAccessToken: string;
  let packageId: string;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([USER_A_EMAIL, USER_B_EMAIL]);

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({ data: { email: USER_A_EMAIL, passwordHash, role: 'USER' } });
    await db.user.create({ data: { email: USER_B_EMAIL, passwordHash, role: 'USER' } });

    const resA = await login(USER_A_EMAIL, TEST_PASSWORD);
    expect(resA.status).toBe(200);
    userAAccessToken = (resA.body as { accessToken: string }).accessToken;

    const resB = await login(USER_B_EMAIL, TEST_PASSWORD);
    expect(resB.status).toBe(200);
    userBAccessToken = (resB.body as { accessToken: string }).accessToken;

    // Buat paket published dengan 2 hari dan item harga diketahui.
    const { weekStart, weekEnd } = makeWeekRange();
    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'orders-test-package-001',
        name: 'orders-test-paket',
        price: 0,
        isPublished: true,
        weekStart: new Date(weekStart),
        weekEnd: new Date(weekEnd),
        deliveryDays: 7,
        packageDays: {
          create: [
            {
              dayOfWeek: 4, // Kamis
              mealSlot: 'LUNCH',
              price: 40000,
              menuName: 'Menu Senin',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ayam', itemPrice: 20000 },
                ],
              },
            },
            {
              dayOfWeek: 4, // Kamis DINNER
              mealSlot: 'DINNER',
              price: 50000,
              menuName: 'Menu Senin Malam',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ayam', itemPrice: 25000 },
                ],
              },
            },
            {
              dayOfWeek: 5, // Jumat
              mealSlot: 'LUNCH',
              price: 42000,
              menuName: 'Menu Selasa',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ikan', itemPrice: 15000 },
                ],
              },
            },
            {
              dayOfWeek: 5, // Jumat DINNER
              mealSlot: 'DINNER',
              price: 52000,
              menuName: 'Menu Selasa Malam',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ikan', itemPrice: 20000 },
                ],
              },
            },
            {
              dayOfWeek: 6, // Sabtu LUNCH, harga sesi belum ditetapkan (tiruan baris hasil backfill)
              mealSlot: 'LUNCH',
              price: 0,
              menuName: 'Menu Rabu',
              packageItems: {
                create: [{ menuItemName: 'Nasi', itemPrice: 10000 }],
              },
            },
          ],
        },
      },
      include: { packageDays: true },
    });
    packageId = pkg.id;

    // Default cut-off di masa depan (boleh pesan).
    await setCutOff(23, 59);

    // Depot + ongkir default: gratis 10 km, tarif 0, tanpa batas maksimal.
    await setDepot(TEST_DEPOT_LAT, TEST_DEPOT_LNG);
    await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 0, maxRadiusKm: null });
  });

  afterAll(async () => {
    await cleanupEmails([USER_A_EMAIL, USER_B_EMAIL]);
    await db.$disconnect();
  });

  describe('POST /orders', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await postAuth('/api/v1/orders', {
        weeklyPackageId: packageId,
        days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }],
      });
      expect(res.status).toBe(401);
    });

    it('menolak body tidak valid (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: '', days: [] },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('tolak jika belum ada alamat (409)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }] },
        { Authorization: `Bearer ${userBAccessToken}` },
      );
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'CONFLICT',
      );
    });

    it('hitung total dari server & status PENDING_PAYMENT (201)', async () => {
      // User A siapkan alamat dulu.
      await putAuth(
        '/api/v1/me/address',
        {
          label: 'Rumah A',
          street: 'Jl. Test A No. 1',
          city: 'Jakarta',
          postalCode: '10110',
        },
        { Authorization: `Bearer ${userAAccessToken}` },
      );

      await setCutOff(23, 59); // pastikan boleh pesan

      // Senin LUNCH: 40000 + 10000 + 20000 = 70000;
      // Selasa LUNCH: 42000 + 10000 + 15000 = 67000; total = 137000.
      const res = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: packageId,
          days: [
            { dayOfWeek: 4, mealSlot: 'LUNCH' },
            { dayOfWeek: 5, mealSlot: 'LUNCH' },
          ],
        },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        id: string;
        status: string;
        totalAmount: number;
        deliveryFee: number;
        orderDays: Array<{
          id: string;
          dayOfWeek: number;
          mealSlot: string;
          dayPrice: number;
          status: string;
        }>;
      };
      expect(body.status).toBe('PENDING_PAYMENT');
      expect(body.totalAmount).toBe(137000);
      expect(body.deliveryFee).toBe(0);
      expect(body.orderDays.length).toBe(2);
      const senin = expectDefined(
        body.orderDays.find((d) => d.dayOfWeek === 4 && d.mealSlot === 'LUNCH'),
        'OrderDay Senin LUNCH tidak ditemukan',
      );
      const selasa = expectDefined(
        body.orderDays.find((d) => d.dayOfWeek === 5 && d.mealSlot === 'LUNCH'),
        'OrderDay Selasa LUNCH tidak ditemukan',
      );
      expect(senin.dayPrice).toBe(70000);
      expect(senin.status).toBe('SCHEDULED');
      expect(selasa.dayPrice).toBe(67000);
      expect(selasa.status).toBe('SCHEDULED');

      // Simpan order ID untuk tes lanjutan.
      testState.orderAId = body.id;
      testState.seninDayId = senin.id;
    });

    it('menerima satu sesi saja (Senin LUNCH) dengan total dari server (201)', async () => {
      await setCutOff(23, 59);
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }] },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        totalAmount: number;
        orderDays: Array<{ dayOfWeek: number; mealSlot: string; dayPrice: number }>;
      };
      expect(body.orderDays.length).toBe(1);
      expect(body.orderDays[0].mealSlot).toBe('LUNCH');
      // Senin LUNCH: 40000 + 10000 + 20000 = 70000.
      expect(body.totalAmount).toBe(70000);
    });

    it('menerima dua sesi di hari yang sama dengan harga berbeda (201)', async () => {
      await setCutOff(23, 59);
      const res = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: packageId,
          days: [
            { dayOfWeek: 4, mealSlot: 'LUNCH' },
            { dayOfWeek: 4, mealSlot: 'DINNER' },
          ],
        },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        totalAmount: number;
        orderDays: Array<{ id: string; dayOfWeek: number; mealSlot: string; dayPrice: number }>;
      };
      expect(body.orderDays.length).toBe(2);
      const lunch = expectDefined(
        body.orderDays.find((d) => d.mealSlot === 'LUNCH'),
        'OrderDay LUNCH tidak ditemukan',
      );
      const dinner = expectDefined(
        body.orderDays.find((d) => d.mealSlot === 'DINNER'),
        'OrderDay DINNER tidak ditemukan',
      );
      // Senin LUNCH: 40000 + 10000 + 20000 = 70000; Senin DINNER: 50000 + 10000 + 25000 = 85000.
      expect(lunch.dayPrice).toBe(70000);
      expect(dinner.dayPrice).toBe(85000);
      expect(body.totalAmount).toBe(155000);
    });

    it('menolak sesi duplikat di hari yang sama (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: packageId,
          days: [
            { dayOfWeek: 4, mealSlot: 'LUNCH' },
            { dayOfWeek: 4, mealSlot: 'LUNCH' },
          ],
        },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak hari ke-7 karena Minggu tutup (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days: [{ dayOfWeek: 7, mealSlot: 'LUNCH' }] },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak input tanpa mealSlot karena sesi wajib dipilih (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days: [{ dayOfWeek: 4 }] },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('mengabaikan harga kiriman klien (harga tetap dihitung server)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: packageId,
          totalAmount: 1000,
          deliveryFee: 50000,
          days: [
            { dayOfWeek: 5, mealSlot: 'LUNCH', dayPrice: 1, price: 1 },
            { dayOfWeek: 5, mealSlot: 'DINNER', dayPrice: 1, price: 1 },
          ],
        },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        totalAmount: number;
        deliveryFee: number;
        orderDays: Array<{ mealSlot: string; dayPrice: number }>;
      };
      const lunch = expectDefined(
        body.orderDays.find((d) => d.mealSlot === 'LUNCH'),
        'OrderDay LUNCH tidak ditemukan',
      );
      const dinner = expectDefined(
        body.orderDays.find((d) => d.mealSlot === 'DINNER'),
        'OrderDay DINNER tidak ditemukan',
      );
      // Selasa LUNCH: 42000 + 10000 + 15000 = 67000; Selasa DINNER: 52000 + 10000 + 20000 = 82000.
      expect(lunch.dayPrice).toBe(67000);
      expect(dinner.dayPrice).toBe(82000);
      expect(body.totalAmount).toBe(149000);
      expect(body.deliveryFee).toBe(0);
    });

    it('menolak memesan sesi yang harga paketnya masih 0 (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days: [{ dayOfWeek: 6, mealSlot: 'LUNCH' }] },
        { Authorization: 'Bearer ' + userAAccessToken },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('cut-off per sesi: sebelum dan sesudah batas untuk LUNCH dan DINNER', async () => {
      // User B siapkan alamat.
      await putAuth(
        '/api/v1/me/address',
        {
          label: 'Rumah B',
          street: 'Jl. Test B No. 1',
          city: 'Jakarta',
          postalCode: '10110',
        },
        { Authorization: `Bearer ${userBAccessToken}` },
      );

      // Paket dengan weekStart lintas tengah malam UTC (2026-12-06T17:00:00Z = Senin 2026-12-07 WIB).
      const cutoffPkg = await db.weeklyPackage.create({
        data: {
          name: 'orders-cutoff-pkg',
          price: 0,
          isPublished: true,
          weekStart: new Date('2026-12-06T17:00:00.000Z'),
          weekEnd: new Date('2026-12-13T16:59:59.000Z'),
          deliveryDays: 6,
          packageDays: {
            create: [
              { dayOfWeek: 3, mealSlot: 'LUNCH', price: 40000, menuName: 'Rabu Siang' },
              { dayOfWeek: 3, mealSlot: 'DINNER', price: 45000, menuName: 'Rabu Malam' },
            ],
          },
        },
      });

      try {
        vi.useFakeTimers({ toFake: ['Date'] });

        // Rabu (dayOfWeek=3) = 2026-12-09 WIB.
        // LUNCH chefStart 08:00 WIB -> batas 12 jam sebelum = 2026-12-08 20:00 WIB.
        vi.setSystemTime(new Date('2026-12-08T19:59:00+07:00'));
        const loginBeforeLunch = await login(USER_B_EMAIL, TEST_PASSWORD);
        const tokenBeforeLunch = (loginBeforeLunch.body as { accessToken: string }).accessToken;
        const okLunch = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: cutoffPkg.id, days: [{ dayOfWeek: 3, mealSlot: 'LUNCH' }] },
          { Authorization: `Bearer ${tokenBeforeLunch}` },
        );
        expect(okLunch.status).toBe(201);

        vi.setSystemTime(new Date('2026-12-08T20:01:00+07:00'));
        const loginAfterLunch = await login(USER_B_EMAIL, TEST_PASSWORD);
        const tokenAfterLunch = (loginAfterLunch.body as { accessToken: string }).accessToken;
        const lateLunch = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: cutoffPkg.id, days: [{ dayOfWeek: 3, mealSlot: 'LUNCH' }] },
          { Authorization: `Bearer ${tokenAfterLunch}` },
        );
        expect(lateLunch.status).toBe(409);
        expect((lateLunch.body as { error: { code: string } }).error.code).toBe('CONFLICT');

        // DINNER chefStart 13:00 WIB -> batas 12 jam sebelum = 2026-12-09 01:00 WIB.
        // Pada 2026-12-09 00:59 WIB, LUNCH sudah tutup tapi DINNER masih boleh.
        vi.setSystemTime(new Date('2026-12-09T00:59:00+07:00'));
        const loginBeforeDinner = await login(USER_B_EMAIL, TEST_PASSWORD);
        const tokenBeforeDinner = (loginBeforeDinner.body as { accessToken: string }).accessToken;
        const okDinner = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: cutoffPkg.id, days: [{ dayOfWeek: 3, mealSlot: 'DINNER' }] },
          { Authorization: `Bearer ${tokenBeforeDinner}` },
        );
        expect(okDinner.status).toBe(201);

        vi.setSystemTime(new Date('2026-12-09T01:01:00+07:00'));
        const loginAfterDinner = await login(USER_B_EMAIL, TEST_PASSWORD);
        const tokenAfterDinner = (loginAfterDinner.body as { accessToken: string }).accessToken;
        const lateDinner = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: cutoffPkg.id, days: [{ dayOfWeek: 3, mealSlot: 'DINNER' }] },
          { Authorization: `Bearer ${tokenAfterDinner}` },
        );
        expect(lateDinner.status).toBe(409);
        expect((lateDinner.body as { error: { code: string } }).error.code).toBe('CONFLICT');
      } finally {
        vi.useRealTimers();
        await db.order.deleteMany({ where: { weeklyPackageId: cutoffPkg.id } });
        await db.weeklyPackage.delete({ where: { id: cutoffPkg.id } });
      }
    });

    it('mengizinkan order sebelum weekStart (minggu depan) dan menolak setelah weekEnd (409)', async () => {
      await putAuth(
        '/api/v1/me/address',
        {
          label: 'Rumah B',
          street: 'Jl. Test B No. 1',
          city: 'Jakarta',
          postalCode: '10110',
        },
        { Authorization: `Bearer ${userBAccessToken}` },
      );

      // Paket untuk Senin 21 Des - Sabtu 26 Des 2026 WIB.
      const nextWeekPkg = await db.weeklyPackage.create({
        data: {
          name: 'orders-next-week-pkg',
          price: 0,
          isPublished: true,
          weekStart: new Date('2026-12-20T17:00:00.000Z'),
          weekEnd: new Date('2026-12-26T16:59:59.000Z'),
          deliveryDays: 6,
          packageDays: {
            create: [{ dayOfWeek: 1, mealSlot: 'LUNCH', price: 35000, menuName: 'Senin Siang' }],
          },
        },
      });

      try {
        vi.useFakeTimers({ toFake: ['Date'] });

        // Order dilakukan Kamis 17 Des 2026 (beberapa hari sebelum weekStart 21 Des 2026) -> 201.
        vi.setSystemTime(new Date('2026-12-17T10:00:00+07:00'));
        const loginEarly = await postAuth(
          '/api/v1/login',
          { email: USER_B_EMAIL, password: TEST_PASSWORD },
          { 'x-rate-limit-key': 'orders-next-week-1' },
        );
        const tokenEarly = (loginEarly.body as { accessToken: string }).accessToken;
        const earlyRes = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: nextWeekPkg.id, days: [{ dayOfWeek: 1, mealSlot: 'LUNCH' }] },
          { Authorization: `Bearer ${tokenEarly}` },
        );
        expect(earlyRes.status).toBe(201);

        // Order setelah weekEnd berakhir (27 Des 2026 WIB) -> 409 CONFLICT.
        vi.setSystemTime(new Date('2026-12-27T00:01:00+07:00'));
        const loginExpired = await postAuth(
          '/api/v1/login',
          { email: USER_B_EMAIL, password: TEST_PASSWORD },
          { 'x-rate-limit-key': 'orders-next-week-2' },
        );
        const tokenExpired = (loginExpired.body as { accessToken: string }).accessToken;
        const expiredRes = await postAuth(
          '/api/v1/orders',
          { weeklyPackageId: nextWeekPkg.id, days: [{ dayOfWeek: 1, mealSlot: 'LUNCH' }] },
          { Authorization: `Bearer ${tokenExpired}` },
        );
        expect(expiredRes.status).toBe(409);
        expect((expiredRes.body as { error: { code: string } }).error.code).toBe('CONFLICT');
      } finally {
        vi.useRealTimers();
        await db.order.deleteMany({ where: { weeklyPackageId: nextWeekPkg.id } });
        await db.weeklyPackage.delete({ where: { id: nextWeekPkg.id } });
      }
    });
  });

  describe('GET /orders', () => {
    it('mengembalikan hanya pesanan milik sendiri (200)', async () => {
      const res = await getAuth('/api/v1/orders', userAAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string }>;
      expect(Array.isArray(body)).toBe(true);
      // User A minimal memiliki 1 order dari tes sebelumnya.
      expect(body.length).toBeGreaterThan(0);
    });

    it('tidak menampilkan pesanan user lain (200)', async () => {
      const res = await getAuth('/api/v1/orders', userBAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string }>;
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      for (const o of body) {
        expect(o.id).not.toBe(orderAId);
      }
    });
  });

  describe('GET /orders/:id', () => {
    it('mengembalikan pesanan milik sendiri (200)', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const res = await getAuth(`/api/v1/orders/${orderAId}`, userAAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { id: string; status: string; totalAmount: number };
      expect(body.id).toBe(orderAId);
      expect(body.status).toBe('PENDING_PAYMENT');
      expect(body.totalAmount).toBe(137000);
    });

    it('IDOR: order milik user lain -> 404 (tidak bocorkan keberadaan)', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const res = await getAuth(`/api/v1/orders/${orderAId}`, userBAccessToken);
      expect(res.status).toBe(404);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'NOT_FOUND',
      );
    });

    it('order yang tidak ada -> 404', async () => {
      const res = await getAuth(
        '/api/v1/orders/non-existent-order-id',
        userAAccessToken,
      );
      expect(res.status).toBe(404);
    });
  });

  describe('PUT /orders/:id/days/:dayId/note', () => {
    it('simpan catatan per hari (200)', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const seninDayId = expectDefined(testState.seninDayId, 'order day Senin belum dibuat');
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${seninDayId}/note`,
        { note: 'Tanpa sambal, pedasnya sedang' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; note: string | null };
      expect(body.id).toBe(seninDayId);
      expect(body.note).toBe('Tanpa sambal, pedasnya sedang');
    });

    it('sanitasi hapus tag HTML (200, note bersih)', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const selasaDay = await db.orderDay.findFirst({
        where: { orderId: orderAId, dayOfWeek: 5, mealSlot: 'LUNCH' },
        select: { id: true },
      });
      const selasaDayId = expectDefined(selasaDay, 'OrderDay Selasa LUNCH tidak ditemukan').id;
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${selasaDayId}/note`,
        { note: '<b>Extra</b> keju<script>alert(1)</script>' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(200);
      const body = res.body as { note: string | null };
      expect(body.note).toBe('Extra keju');
    });

    it('tolak catatan lebih dari 200 karakter (400)', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const seninDayId = expectDefined(testState.seninDayId, 'order day Senin belum dibuat');
      const longNote = 'a'.repeat(201);
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${seninDayId}/note`,
        { note: longNote },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'VALIDATION_ERROR',
      );
    });

    it('IDOR: catatan order milik user lain -> 404', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const seninDayId = expectDefined(testState.seninDayId, 'order day Senin belum dibuat');
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${seninDayId}/note`,
        { note: 'hack by user B' },
        { Authorization: `Bearer ${userBAccessToken}` },
      );
      expect(res.status).toBe(404);
    });

    it('dayId yang tidak milik order tsb -> 404', async () => {
      const orderAId = expectDefined(testState.orderAId, 'order A belum dibuat');
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/day-id-yang-salah/note`,
        { note: 'coba' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(404);
    });
  });

  describe('Ongkir (jarak garis lurus depot → alamat)', () => {
    const SENIN_LUNCH = { dayOfWeek: 4, mealSlot: 'LUNCH' };
    const SENIN_DINNER = { dayOfWeek: 4, mealSlot: 'DINNER' };

    interface OrderBody {
      id: string;
      totalAmount: number;
      deliveryFee: number;
      orderDays: Array<{
        dayOfWeek: number;
        mealSlot: string;
        quantity: number;
        deliveryFee: number;
      }>;
    }

    async function createOrderForUserA(
      days: Array<{ dayOfWeek: number; mealSlot: string; quantity?: number }>,
    ) {
      await setCutOff(23, 59);
      return postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, days },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
    }

    beforeAll(async () => {
      // Pastikan user A punya alamat default (dibuat ulang bila describe ini
      // dijalankan terpisah).
      await putAuth(
        '/api/v1/me/address',
        {
          label: 'Rumah A',
          street: 'Jl. Test A No. 1',
          city: 'Jakarta',
          postalCode: '10110',
        },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      await setDepot(TEST_DEPOT_LAT, TEST_DEPOT_LNG);
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 3000, maxRadiusKm: null });
    });

    afterEach(async () => {
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 3000, maxRadiusKm: null });
      await setDefaultAddressCoords(USER_A_EMAIL, TEST_DEPOT_LAT, TEST_DEPOT_LNG);
    });

    it('alamat di dalam radius gratis => ongkir 0', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(5), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // Senin LUNCH = 40000 + 10000 + 20000 = 70000, tanpa ongkir.
      expect(body.totalAmount).toBe(70000);
      expect(body.deliveryFee).toBe(0);
      expect(body.orderDays[0].deliveryFee).toBe(0);
    });

    it('alamat tepat di batas radius gratis => ongkir 0', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(10), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      expect(body.deliveryFee).toBe(0);
      expect(body.totalAmount).toBe(70000);
    });

    it('1 km di atas radius => tarif x 1', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(11), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // ceil(11 - 10) = 1 km * 3000 = 3000.
      expect(body.deliveryFee).toBe(3000);
      expect(body.totalAmount).toBe(73000);
      expect(body.orderDays[0].deliveryFee).toBe(3000);
    });

    it('kelebihan jarak 10,1 km dibulatkan ke atas => 11 km', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(20.1), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // ceil(20,1 - 10) = 11 km * 3000 = 33000.
      expect(body.deliveryFee).toBe(33000);
      expect(body.totalAmount).toBe(103000);
    });

    it('dua sesi di hari yang sama dikenakan ongkir per sesi', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH, SENIN_DINNER]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // Ongkir per sesi = ceil(12 - 10) * 3000 = 6000; dua sesi = 12000.
      expect(body.deliveryFee).toBe(12000);
      // 70000 (LUNCH) + 85000 (DINNER) + 12000 = 167000.
      expect(body.totalAmount).toBe(167000);
      for (const day of body.orderDays) {
        expect(day.deliveryFee).toBe(6000);
      }
    });

    it('tarif diubah admin tidak mengubah pesanan lama', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const created = await createOrderForUserA([SENIN_LUNCH]);
      expect(created.status).toBe(201);
      const createdBody = created.body as OrderBody;
      expect(createdBody.deliveryFee).toBe(6000);
      expect(createdBody.totalAmount).toBe(76000);

      // Admin menaikkan tarif setelah pesanan dibuat.
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 9000, maxRadiusKm: null });

      const after = await getAuth(`/api/v1/orders/${createdBody.id}`, userAAccessToken);
      expect(after.status).toBe(200);
      const afterBody = after.body as OrderBody;
      expect(afterBody.deliveryFee).toBe(6000);
      expect(afterBody.totalAmount).toBe(76000);
      expect(afterBody.orderDays[0].deliveryFee).toBe(6000);

      // Pesanan baru memakai tarif baru: 2 km * 9000 = 18000.
      const fresh = await createOrderForUserA([SENIN_LUNCH]);
      expect(fresh.status).toBe(201);
      expect((fresh.body as OrderBody).deliveryFee).toBe(18000);
    });

    it('alamat melebihi max_delivery_radius_km ditolak (409) tanpa membuat pesanan', async () => {
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 3000, maxRadiusKm: 12 });
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(15), TEST_DEPOT_LNG);

      const before = await db.order.count({ where: { user: { email: USER_A_EMAIL } } });
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(409);
      const body = res.body as { error: { code: string; message: string } };
      expect(body.error.code).toBe('CONFLICT');
      expect(body.error.message).toContain('jangkauan');
      const after = await db.order.count({ where: { user: { email: USER_A_EMAIL } } });
      expect(after).toBe(before);
    });

    it('alamat dengan koordinat tidak valid ditolak (409)', async () => {
      // Alamat tidak bisa disimpan tanpa koordinat lewat API (kolom NOT NULL),
      // jadi kondisi "tanpa koordinat" disimulasikan dengan koordinat di luar
      // rentang bumi (999° lintang) yang tidak mungkin berasal dari geocoding.
      await setDefaultAddressCoords(USER_A_EMAIL, 999, TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(409);
      const body = res.body as { error: { code: string; message: string } };
      expect(body.error.code).toBe('CONFLICT');
      expect(body.error.message).toContain('koordinat');
    });

    it('nominal pembayaran memuat ongkir', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const created = await createOrderForUserA([SENIN_LUNCH]);
      expect(created.status).toBe(201);
      const createdBody = created.body as OrderBody;
      // 70000 + 6000 ongkir.
      expect(createdBody.totalAmount).toBe(76000);

      const pay = await postAuth(
        `/api/v1/orders/${createdBody.id}/pay`,
        { method: 'QRIS' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(pay.status).toBe(201);
      expect((pay.body as { amount: number }).amount).toBe(76000);
    });

    it('3 box pada satu sesi tetap dikenakan ongkir 1x', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([{ ...SENIN_LUNCH, quantity: 3 }]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // Ongkir 1x per sesi = 6000; harga 70000 x 3 box = 210000.
      expect(body.deliveryFee).toBe(6000);
      expect(body.totalAmount).toBe(216000);
      expect(body.orderDays[0].quantity).toBe(3);
      expect(body.orderDays[0].deliveryFee).toBe(6000);
    });

    it('ongkir dihitung per sesi, bukan per box (2 box, 2 sesi)', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([
        { dayOfWeek: 4, mealSlot: 'LUNCH', quantity: 2 },
        { dayOfWeek: 5, mealSlot: 'LUNCH', quantity: 2 },
      ]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      // Dua sesi x 6000 = 12000 (bukan 4 x 6000).
      expect(body.deliveryFee).toBe(12000);
      // (70000 + 67000) x 2 box + 12000 ongkir = 286000.
      expect(body.totalAmount).toBe(286000);
    });

    it('dua sesi di hari yang sama dengan 2 box: ongkir 2x sesi', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([
        { dayOfWeek: 4, mealSlot: 'LUNCH', quantity: 2 },
        { dayOfWeek: 4, mealSlot: 'DINNER', quantity: 2 },
      ]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      expect(body.deliveryFee).toBe(12000);
      // (70000 + 85000) x 2 box + 12000 ongkir = 322000.
      expect(body.totalAmount).toBe(322000);
    });

    it('jumlah box tanpa diisi berarti 1 box', async () => {
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(5), TEST_DEPOT_LNG);
      const res = await createOrderForUserA([SENIN_LUNCH]);
      expect(res.status).toBe(201);
      const body = res.body as OrderBody;
      expect(body.orderDays[0].quantity).toBe(1);
    });

    it('menolak jumlah box 0 (400)', async () => {
      const res = await createOrderForUserA([{ ...SENIN_LUNCH, quantity: 0 }]);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak jumlah box di atas batas 20 (400)', async () => {
      const res = await createOrderForUserA([{ ...SENIN_LUNCH, quantity: 21 }]);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('menolak jumlah box pecahan (400)', async () => {
      const res = await createOrderForUserA([{ ...SENIN_LUNCH, quantity: 1.5 }]);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Harga fix paket mingguan & Menu Sekali Pesan', () => {
    it('menghitung harga paket mingguan proporsional dari harga fix / 12 (6 sesi & 12 sesi)', async () => {
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 3000, maxRadiusKm: null });
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      await setCutOff(23, 59);

      const fixedWeekStart = new Date('2030-01-06T17:00:00.000Z'); // Senin 2030-01-07 00:00 WIB
      const fixedWeekEnd = new Date('2030-01-13T16:59:59.000Z');
      const fixedPkg = await db.weeklyPackage.create({
        data: {
          id: 'orders-test-fixed-pkg',
          name: 'Paket Fix 350rb',
          price: 350000,
          isPublished: true,
          weekStart: fixedWeekStart,
          weekEnd: fixedWeekEnd,
          deliveryDays: 6,
          packageDays: {
            create: [1, 2, 3, 4, 5, 6].flatMap((d) => [
              { dayOfWeek: d, mealSlot: 'LUNCH' as const, price: 0, menuName: `Menu ${d} Siang` },
              { dayOfWeek: d, mealSlot: 'DINNER' as const, price: 0, menuName: `Menu ${d} Malam` },
            ]),
          },
        },
      });

      const prevCutoff = await db.setting.findUnique({ where: { key: 'order_cutoff_hours' } });
      await db.setting.upsert({
        where: { key: 'order_cutoff_hours' },
        create: { key: 'order_cutoff_hours', value: 1 },
        update: { value: 1 },
      });

      try {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2030-01-07T01:00:00+07:00'));
        const loginRes = await login(USER_A_EMAIL, TEST_PASSWORD);
        const freshToken = (loginRes.body as { accessToken: string }).accessToken;

        // Pilih 6 sesi (Senin, Rabu, Jumat pagi & sore)
        const res6 = await postAuth(
          '/api/v1/orders',
          {
            weeklyPackageId: fixedPkg.id,
            days: [
              { dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1 },
              { dayOfWeek: 1, mealSlot: 'DINNER', quantity: 1 },
              { dayOfWeek: 3, mealSlot: 'LUNCH', quantity: 1 },
              { dayOfWeek: 3, mealSlot: 'DINNER', quantity: 1 },
              { dayOfWeek: 5, mealSlot: 'LUNCH', quantity: 1 },
              { dayOfWeek: 5, mealSlot: 'DINNER', quantity: 1 },
            ],
          },
          { Authorization: `Bearer ${freshToken}` },
        );
        expect(res6.status).toBe(201);
        const body6 = res6.body as { totalAmount: number; deliveryFee: number };
        // 350000 / 12 = 29166.67 -> x 6 = 175000 + ongkir 6 x 6000 (36000) = 211000
        expect(body6.deliveryFee).toBe(36000);
        expect(body6.totalAmount).toBe(211000);

        // Pilih semua 12 sesi
        const res12 = await postAuth(
          '/api/v1/orders',
          {
            weeklyPackageId: fixedPkg.id,
            days: [1, 2, 3, 4, 5, 6].flatMap((d) => [
              { dayOfWeek: d, mealSlot: 'LUNCH', quantity: 1 },
              { dayOfWeek: d, mealSlot: 'DINNER', quantity: 1 },
            ]),
          },
          { Authorization: `Bearer ${freshToken}` },
        );
        expect(res12.status).toBe(201);
        const body12 = res12.body as { totalAmount: number; deliveryFee: number };
        expect(body12.deliveryFee).toBe(72000);
        expect(body12.totalAmount).toBe(422000);
      } finally {
        vi.useRealTimers();
        if (prevCutoff) {
          await db.setting.update({
            where: { key: 'order_cutoff_hours' },
            data: { value: prevCutoff.value as object },
          });
        } else {
          await db.setting.deleteMany({ where: { key: 'order_cutoff_hours' } });
        }
        await db.order.deleteMany({ where: { weeklyPackageId: fixedPkg.id } });
        await db.weeklyPackage.delete({ where: { id: fixedPkg.id } });
      }
    });

    it('membuat pesanan menu sekali pesan pada hari Senin-Sabtu dan menolak hari Minggu', async () => {
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 3000, maxRadiusKm: null });
      await setDefaultAddressCoords(USER_A_EMAIL, latitudeAtDistanceKm(12), TEST_DEPOT_LNG);
      await setCutOff(23, 59);

      const singleMenu = await db.singleMenu.create({
        data: {
          name: 'Nasi Goreng Kampung Spesial',
          description: 'Sekali pesan',
          price: 35000,
          isPublished: true,
        },
      });

      try {
        // 2030-01-07 adalah Senin (dayOfWeek = 1) di masa depan (bebas cut-off)
        const okRes = await postAuth(
          '/api/v1/orders',
          {
            singleMenuId: singleMenu.id,
            orderDate: '2030-01-07',
            mealSlot: 'DINNER',
            quantity: 2,
            note: 'Pedas sedang',
          },
          { Authorization: `Bearer ${userAAccessToken}` },
        );
        expect(okRes.status).toBe(201);
        const okBody = okRes.body as {
          id: string;
          totalAmount: number;
          deliveryFee: number;
          orderDays: Array<{ dayOfWeek: number; mealSlot: string; quantity: number; dayPrice: number }>;
        };
        expect(okBody.deliveryFee).toBe(6000);
        expect(okBody.totalAmount).toBe(35000 * 2 + 6000);
        expect(okBody.orderDays[0].dayOfWeek).toBe(1);
        expect(okBody.orderDays[0].mealSlot).toBe('DINNER');
        expect(okBody.orderDays[0].quantity).toBe(2);

        // 2030-01-06 adalah Minggu (tutup)
        const sundayRes = await postAuth(
          '/api/v1/orders',
          {
            singleMenuId: singleMenu.id,
            orderDate: '2030-01-06',
            mealSlot: 'LUNCH',
            quantity: 1,
          },
          { Authorization: `Bearer ${userAAccessToken}` },
        );
        expect(sundayRes.status).toBe(400);
        expect((sundayRes.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
      } finally {
        await db.orderDay.deleteMany({ where: { singleMenuId: singleMenu.id } });
        await db.order.deleteMany({
          where: { weeklyPackageId: null, orderDays: { none: {} } },
        });
        await db.singleMenu.delete({ where: { id: singleMenu.id } });
      }
    });
  });

  describe('POST /api/v1/orders/:id/cancel', () => {
    it('401 tanpa token, 404 untuk pesanan milik user lain, 200 sukses membatalkan pesanan PENDING_PAYMENT, 409 jika sudah dibayar atau batal', async () => {
      const noAuth = await postAuth(`/api/v1/orders/${testState.orderAId}/cancel`, {});
      expect(noAuth.status).toBe(401);

      // IDOR: user B tidak boleh melihat/membatalkan order user A
      const idorRes = await postAuth(
        `/api/v1/orders/${testState.orderAId}/cancel`,
        {},
        { Authorization: `Bearer ${userBAccessToken}` },
      );
      expect(idorRes.status).toBe(404);

      // Buat order baru milik user A untuk dibatalkan
      await setDeliverySettings({ freeRadiusKm: 10, feePerKm: 0, maxRadiusKm: null });
      const createdRes = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: packageId,
          days: [{ dayOfWeek: 4, mealSlot: 'LUNCH', quantity: 1 }],
        },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(createdRes.status).toBe(201);
      const createdOrder = createdRes.body as { id: string };

      try {
        const cancelRes = await postAuth(
          `/api/v1/orders/${createdOrder.id}/cancel`,
          {},
          { Authorization: `Bearer ${userAAccessToken}` },
        );
        expect(cancelRes.status).toBe(200);
        const cancelBody = cancelRes.body as {
          id: string;
          status: string;
          orderDays: Array<{ status: string }>;
        };
        expect(cancelBody.id).toBe(createdOrder.id);
        expect(cancelBody.status).toBe('CANCELLED');
        expect(cancelBody.orderDays.every((d) => d.status === 'CANCELLED')).toBe(true);

        // Tidak bisa dibatalkan dua kali -> 409 CONFLICT
        const cancelAgain = await postAuth(
          `/api/v1/orders/${createdOrder.id}/cancel`,
          {},
          { Authorization: `Bearer ${userAAccessToken}` },
        );
        expect(cancelAgain.status).toBe(409);

        // Order PAID tidak bisa dibatalkan lewat endpoint ini -> 409 CONFLICT
        await db.order.update({
          where: { id: createdOrder.id },
          data: { status: 'PAID' },
        });
        const cancelPaid = await postAuth(
          `/api/v1/orders/${createdOrder.id}/cancel`,
          {},
          { Authorization: `Bearer ${userAAccessToken}` },
        );
        expect(cancelPaid.status).toBe(409);
      } finally {
        await db.statusLog.deleteMany({ where: { entityId: createdOrder.id } });
        await db.orderDay.deleteMany({ where: { orderId: createdOrder.id } });
        await db.order.deleteMany({ where: { id: createdOrder.id } });
      }
    });
  });
});
