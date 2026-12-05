import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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
  const weekStart = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();
  const weekEnd = new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString();
  return { weekStart, weekEnd };
}

describe('Orders (M4)', () => {
  let userAAccessToken: string;
  let userBAccessToken: string;
  let packageId: string;
  let dayIds: Record<number, string> = {};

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
              dayOfWeek: 1, // Senin
              menuName: 'Menu Senin',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ayam', itemPrice: 20000 },
                ],
              },
            },
            {
              dayOfWeek: 2, // Selasa
              menuName: 'Menu Selasa',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ikan', itemPrice: 15000 },
                ],
              },
            },
          ],
        },
      },
      include: { packageDays: true },
    });
    packageId = pkg.id;
    for (const day of pkg.packageDays) {
      dayIds[day.dayOfWeek] = day.id;
    }

    // Default cut-off di masa depan (boleh pesan).
    await setCutOff(23, 59);
  });

  afterAll(async () => {
    await cleanupEmails([USER_A_EMAIL, USER_B_EMAIL]);
    await db.$disconnect();
  });

  describe('POST /orders', () => {
    it('menolak tanpa token (401)', async () => {
      const res = await postAuth('/api/v1/orders', {
        weeklyPackageId: packageId,
        dayOfWeek: [1],
      });
      expect(res.status).toBe(401);
    });

    it('menolak body tidak valid (400)', async () => {
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: '', dayOfWeek: [] },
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
        { weeklyPackageId: packageId, dayOfWeek: [1] },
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

      // Senin: 10000 + 20000 = 30000; Selasa: 10000 + 15000 = 25000; total = 55000.
      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, dayOfWeek: [1, 2] },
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
          dayPrice: number;
          status: string;
        }>;
      };
      expect(body.status).toBe('PENDING_PAYMENT');
      expect(body.totalAmount).toBe(55000);
      expect(body.deliveryFee).toBe(0);
      expect(body.orderDays.length).toBe(2);
      const senin = body.orderDays.find((d) => d.dayOfWeek === 1);
      const selasa = body.orderDays.find((d) => d.dayOfWeek === 2);
      expect(senin!.dayPrice).toBe(30000);
      expect(senin!.status).toBe('SCHEDULED');
      expect(selasa!.dayPrice).toBe(25000);
      expect(selasa!.status).toBe('SCHEDULED');

      // Simpan order ID untuk tes lanjutan.
      testState.orderAId! = body.id;
      testState.seninDayId! = senin!.id;
    });

    it('tolak setelah cut-off (409)', async () => {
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

      // Set cut-off ke jam 0 (sudah lewat kapan pun setelah midnight).
      await setCutOff(0, 0);

      const res = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: packageId, dayOfWeek: [1] },
        { Authorization: `Bearer ${userBAccessToken}` },
      );
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        'CONFLICT',
      );

      // Kembalikan cut-off ke masa depan agar tes lain tidak terpengaruh.
      await setCutOff(23, 59);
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
      const orderAId = testState.orderAId!;
      for (const o of body) {
        expect(o.id).not.toBe(orderAId);
      }
    });
  });

  describe('GET /orders/:id', () => {
    it('mengembalikan pesanan milik sendiri (200)', async () => {
      const orderAId = testState.orderAId!;
      const res = await getAuth(`/api/v1/orders/${orderAId}`, userAAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { id: string; status: string; totalAmount: number };
      expect(body.id).toBe(orderAId);
      expect(body.status).toBe('PENDING_PAYMENT');
      expect(body.totalAmount).toBe(55000);
    });

    it('IDOR: order milik user lain -> 404 (tidak bocorkan keberadaan)', async () => {
      const orderAId = testState.orderAId!;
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
      const orderAId = testState.orderAId!;
      const seninDayId = testState.seninDayId!;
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
      const orderAId = testState.orderAId!;
      const selasaDay = await db.orderDay.findFirst({
        where: { orderId: orderAId, dayOfWeek: 2 },
        select: { id: true },
      });
      expect(selasaDay).not.toBeNull();
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${selasaDay!.id}/note`,
        { note: '<b>Extra</b> keju<script>alert(1)</script>' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(200);
      const body = res.body as { note: string | null };
      expect(body.note).toBe('Extra keju');
    });

    it('tolak catatan lebih dari 200 karakter (400)', async () => {
      const orderAId = testState.orderAId!;
      const seninDayId = testState.seninDayId!;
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
      const orderAId = testState.orderAId!;
      const seninDayId = testState.seninDayId!;
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/${seninDayId}/note`,
        { note: 'hack by user B' },
        { Authorization: `Bearer ${userBAccessToken}` },
      );
      expect(res.status).toBe(404);
    });

    it('dayId yang tidak milik order tsb -> 404', async () => {
      const orderAId = testState.orderAId!;
      const res = await putAuth(
        `/api/v1/orders/${orderAId}/days/day-id-yang-salah/note`,
        { note: 'coba' },
        { Authorization: `Bearer ${userAAccessToken}` },
      );
      expect(res.status).toBe(404);
    });
  });
});