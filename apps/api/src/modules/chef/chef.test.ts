import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { hashPassword } from '../../lib/auth';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const CHEF_EMAIL = 'chef-test-chef@example.com';
const USER_A_EMAIL = 'chef-test-user-a@example.com';
const USER_B_EMAIL = 'chef-test-user-b@example.com';
const ADMIN_EMAIL = 'chef-test-admin@example.com';
const COURIER_EMAIL = 'chef-test-courier@example.com';
const TEST_PASSWORD = 'TestPassword123!';

const SENIN_DATE = '2026-12-07'; // Senin, dalam minggu 2026-12-07 .. 2026-12-13

interface TestState {
  chefAccessToken?: string;
  userAAccessToken?: string;
  userBAccessToken?: string;
  adminAccessToken?: string;
  courierAccessToken?: string;
  packageId?: string;
  orderAId?: string;
  orderBSeninId?: string;
  orderCPendingId?: string;
  orderDSeninId?: string;
  orderAIdSeninDayId?: string;
  orderBSeninDayId?: string;
  orderCSeninDayId?: string;
  orderDSeninDayId?: string;
}

const testState: TestState = {};

async function cleanupEmails(emails: string[]): Promise<void> {
  await db.refundItem.deleteMany({ where: { refund: { orderDay: { order: { weeklyPackageId: { startsWith: 'chef-test-' } } } } } });
  await db.refund.deleteMany({ where: { orderDay: { order: { weeklyPackageId: { startsWith: 'chef-test-' } } } } });
  await db.payment.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'chef-test-' } } } });
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.statusLog.deleteMany({});
  await db.orderDay.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'chef-test-' } } } });
  await db.order.deleteMany({ where: { weeklyPackageId: { startsWith: 'chef-test-' } } });
  await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: { startsWith: 'chef-test-' } } } });
  await db.packageDay.deleteMany({ where: { weeklyPackageId: { startsWith: 'chef-test-' } } });
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'chef-test-' } } });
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

async function postAuth(path: string, body: unknown, token?: string, headers?: Record<string, string>) {
  return request('POST', path, body, { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers });
}

async function getAuth(path: string, token?: string) {
  const h: Record<string, string> = {};
  if (token) h.Authorization = `Bearer ${token}`;
  return request('GET', path, undefined, h);
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

function makeUsers() {
  return [
    { email: CHEF_EMAIL, role: 'CHEF' as const },
    { email: USER_A_EMAIL, role: 'USER' as const },
    { email: USER_B_EMAIL, role: 'USER' as const },
    { email: ADMIN_EMAIL, role: 'ADMIN' as const },
    { email: COURIER_EMAIL, role: 'COURIER' as const },
  ];
}

describe('Chef recap & ready (M7)', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([CHEF_EMAIL, USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL, COURIER_EMAIL]);

    const passwordHash = await hashPassword(TEST_PASSWORD);
    for (const u of makeUsers()) {
      await db.user.create({ data: { email: u.email, passwordHash, role: u.role, isActive: true } });
    }

    const tokens: Record<string, string> = {};
    for (const email of [CHEF_EMAIL, USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL, COURIER_EMAIL]) {
      const res = await login(email, TEST_PASSWORD);
      expect(res.status).toBe(200);
      tokens[email] = (res.body as { accessToken: string }).accessToken;
    }
    testState.chefAccessToken = tokens[CHEF_EMAIL];
    testState.userAAccessToken = tokens[USER_A_EMAIL];
    testState.userBAccessToken = tokens[USER_B_EMAIL];
    testState.adminAccessToken = tokens[ADMIN_EMAIL];
    testState.courierAccessToken = tokens[COURIER_EMAIL];

    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'chef-test-package-001',
        name: 'chef-test-paket',
        price: 35000,
        isPublished: true,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        deliveryDays: 7,
        packageDays: {
          create: [
            {
              dayOfWeek: 1, // Senin
              menuName: 'Menu Senin',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi putih', itemPrice: 10000 },
                  { menuItemName: 'Ayam panggang', itemPrice: 25000 },
                ],
              },
            },
            {
              dayOfWeek: 2, // Selasa
              menuName: 'Menu Selasa',
              packageItems: {
                create: [{ menuItemName: 'Nasi putih', itemPrice: 10000 }, { menuItemName: 'Ikan bakar', itemPrice: 20000 }],
              },
            },
          ],
        },
      },
    });
    testState.packageId = pkg.id;

    const userA = await db.user.findUnique({ where: { email: USER_A_EMAIL } });
    if (!userA) throw new Error('User A tidak ditemukan');

    const orderA = await db.order.create({
      data: {
        userId: userA.id,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 35000,
        deliveryFee: 0,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        orderDays: {
          create: {
            dayOfWeek: 1,
            status: 'IN_PRODUCTION',
            dayPrice: 35000,
            deliveryFee: 0,
            note: 'Tanpa sambal, pedasnya sedang',
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderAId = orderA.id;
    testState.orderAIdSeninDayId = orderA.orderDays[0].id;

    const orderB = await db.order.create({
      data: {
        userId: userA.id,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 35000,
        deliveryFee: 0,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        orderDays: {
          create: {
            dayOfWeek: 1,
            status: 'CANCELLED',
            dayPrice: 35000,
            deliveryFee: 0,
            note: 'Batalkan, sudah tidak butuh',
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderBSeninDayId = orderB.orderDays[0].id;

    const orderC = await db.order.create({
      data: {
        userId: userA.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 35000,
        deliveryFee: 0,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        orderDays: {
          create: {
            dayOfWeek: 1,
            status: 'SCHEDULED',
            dayPrice: 35000,
            deliveryFee: 0,
            note: 'Tunggu konfirmasi pembayaran',
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderCPendingId = orderC.id;
    testState.orderCSeninDayId = orderC.orderDays[0].id;

    const orderD = await db.order.create({
      data: {
        userId: userA.id,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 35000,
        deliveryFee: 0,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        orderDays: {
          create: {
            dayOfWeek: 1,
            status: 'SCHEDULED',
            dayPrice: 35000,
            deliveryFee: 0,
            note: 'Belum dimulai',
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderDSeninDayId = orderD.orderDays[0].id;
  });

  afterAll(async () => {
    await cleanupEmails([CHEF_EMAIL, USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL, COURIER_EMAIL]);
    await db.$disconnect();
  });

  describe('GET /chef/recap?date=', () => {
    it('tanpa token -> 401', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SENIN_DATE}`);
      expect(res.status).toBe(401);
    });

    it('peran USER -> 403', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SENIN_DATE}`, testState.userAAccessToken);
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('peran ADMIN -> 403', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SENIN_DATE}`, testState.adminAccessToken);
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('peran COURIER -> 403', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SENIN_DATE}`, testState.courierAccessToken);
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('tanpa query date -> 400', async () => {
      const res = await getAuth('/api/v1/chef/recap', testState.chefAccessToken);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('format date salah -> 400', async () => {
      const res = await getAuth('/api/v1/chef/recap?date=07-12-2026', testState.chefAccessToken);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('CHEF lihat rekap Senin: hanya PAID & non-CANCELLED, tanpa field pembayaran (200)', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SENIN_DATE}`, testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as {
        date: string;
        dayOfWeek: number;
        items: Array<{ menuItemName: string; jumlah: number }>;
        notes: Array<{ orderDayId: string; dayOfWeek: number; note: string | null }>;
        totalOrderDays: number;
      };
      expect(body.date).toBe(SENIN_DATE);
      expect(body.dayOfWeek).toBe(1);
// orderD (PAID, Senin, SCHEDULED) ikut terhitung dalam rekap: PRD C-01 hanya
// menghitung order PAID dan order day yang bukan CANCELLED.
      expect(body.totalOrderDays).toBe(2);
      const nasi = body.items.find((i) => i.menuItemName === 'Nasi putih');
      const ayam = body.items.find((i) => i.menuItemName === 'Ayam panggang');
      expect(nasi?.jumlah).toBe(2);
      expect(ayam?.jumlah).toBe(2);
      expect(body.notes.length).toBe(2);
      const noteA = body.notes.find((n) => n.orderDayId === testState.orderAIdSeninDayId);
      const noteD = body.notes.find((n) => n.orderDayId === testState.orderDSeninDayId);
      expect(noteA?.note).toBe('Tanpa sambal, pedasnya sedang');
      expect(noteD?.note).toBe('Belum dimulai');
      const payload = JSON.stringify(body);
      expect(payload).not.toContain('payment');
      expect(payload).not.toContain('invoice');
      expect(payload).not.toContain('providerRef');
      expect(payload).not.toContain('paidAt');
    });

    it('tanggal lain (Selasa) tidak ada order -> total 0 (200)', async () => {
      const res = await getAuth('/api/v1/chef/recap?date=2026-12-08', testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { totalOrderDays: number; items: unknown[]; notes: unknown[] };
      expect(body.totalOrderDays).toBe(0);
      expect(body.items).toEqual([]);
      expect(body.notes).toEqual([]);
    });
  });

  describe('GET /chef/recap?date= per sesi (LUNCH/DINNER) + jumlah box', () => {
    const SLOT_DATE = '2027-01-04'; // Senin pada minggu 2027-01-04 .. 2027-01-10
    let lunchDayId = '';
    let dinnerDayId = '';

    beforeAll(async () => {
      const userA = await db.user.findUnique({ where: { email: USER_A_EMAIL } });
      if (!userA) throw new Error('User A tidak ditemukan');

      const pkg = await db.weeklyPackage.create({
        data: {
          id: 'chef-test-slot-package',
          name: 'chef-test-slot-paket',
          price: 35000,
          isPublished: true,
          weekStart: new Date('2027-01-04T00:00:00Z'),
          weekEnd: new Date('2027-01-10T23:59:59Z'),
          deliveryDays: 6,
          packageDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                price: 35000,
                menuName: 'Menu Senin Siang',
                packageItems: {
                  create: [
                    { menuItemName: 'Nasi putih', itemPrice: 10000 },
                    { menuItemName: 'Ayam panggang', itemPrice: 25000 },
                  ],
                },
              },
              {
                dayOfWeek: 1,
                mealSlot: 'DINNER',
                price: 40000,
                menuName: 'Menu Senin Malam',
                packageItems: {
                  create: [
                    { menuItemName: 'Nasi putih', itemPrice: 10000 },
                    { menuItemName: 'Ikan bakar', itemPrice: 20000 },
                  ],
                },
              },
            ],
          },
        },
      });

      const lunchOrder = await db.order.create({
        data: {
          userId: userA.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 35000,
          deliveryFee: 0,
          weekStart: new Date('2027-01-04T00:00:00Z'),
          weekEnd: new Date('2027-01-10T23:59:59Z'),
          orderDays: {
            create: {
              dayOfWeek: 1,
              mealSlot: 'LUNCH',
              quantity: 1,
              status: 'SCHEDULED',
              dayPrice: 35000,
              deliveryFee: 0,
              note: 'Tanpa sambal',
            },
          },
        },
        include: { orderDays: true },
      });
      lunchDayId = lunchOrder.orderDays[0].id;

      const dinnerOrder = await db.order.create({
        data: {
          userId: userA.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 120000,
          deliveryFee: 0,
          weekStart: new Date('2027-01-04T00:00:00Z'),
          weekEnd: new Date('2027-01-10T23:59:59Z'),
          orderDays: {
            create: {
              dayOfWeek: 1,
              mealSlot: 'DINNER',
              quantity: 3,
              status: 'SCHEDULED',
              dayPrice: 40000,
              deliveryFee: 0,
              note: 'Pedas',
            },
          },
        },
        include: { orderDays: true },
      });
      dinnerDayId = dinnerOrder.orderDays[0].id;
    });

    it('boxes = total box dan items = porsi (item per box x jumlah box)', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SLOT_DATE}`, testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as {
        totalOrderDays: number;
        boxes: number;
        items: Array<{ menuItemName: string; jumlah: number }>;
      };
      expect(body.totalOrderDays).toBe(2);
      // LUNCH 1 box + DINNER 3 box.
      expect(body.boxes).toBe(4);

      const nasi = body.items.find((i) => i.menuItemName === 'Nasi putih');
      const ayam = body.items.find((i) => i.menuItemName === 'Ayam panggang');
      const ikan = body.items.find((i) => i.menuItemName === 'Ikan bakar');
      expect(nasi?.jumlah).toBe(4); // 1 porsi LUNCH + 3 porsi DINNER
      expect(ayam?.jumlah).toBe(1); // hanya LUNCH
      expect(ikan?.jumlah).toBe(3); // hanya DINNER
    });

    it('sessions memisahkan LUNCH dan DINNER beserta jumlah box', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SLOT_DATE}`, testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as {
        sessions: Array<{
          orderDayId: string;
          mealSlot: string;
          quantity: number;
          items: string[];
          note: string | null;
        }>;
      };
      expect(body.sessions.length).toBe(2);
      const lunch = body.sessions.find((s) => s.mealSlot === 'LUNCH');
      const dinner = body.sessions.find((s) => s.mealSlot === 'DINNER');
      if (!lunch || !dinner) throw new Error('Sesi LUNCH/DINNER tidak lengkap');
      expect(lunch.orderDayId).toBe(lunchDayId);
      expect(lunch.quantity).toBe(1);
      expect(lunch.items).toEqual(['Nasi putih', 'Ayam panggang']);
      expect(dinner.orderDayId).toBe(dinnerDayId);
      expect(dinner.quantity).toBe(3);
      expect(dinner.items).toEqual(['Nasi putih', 'Ikan bakar']);
    });

    it('catatan per sesi membawa mealSlot', async () => {
      const res = await getAuth(`/api/v1/chef/recap?date=${SLOT_DATE}`, testState.chefAccessToken);
      const body = res.body as {
        notes: Array<{ orderDayId: string; mealSlot: string; note: string | null }>;
      };
      expect(body.notes.length).toBe(2);
      const lunchNote = body.notes.find((n) => n.orderDayId === lunchDayId);
      const dinnerNote = body.notes.find((n) => n.orderDayId === dinnerDayId);
      expect(lunchNote?.mealSlot).toBe('LUNCH');
      expect(lunchNote?.note).toBe('Tanpa sambal');
      expect(dinnerNote?.mealSlot).toBe('DINNER');
      expect(dinnerNote?.note).toBe('Pedas');
    });
  });

  describe('POST /chef/days/:id/ready', () => {
    it('tanpa token -> 401', async () => {
      const res = await postAuth(`/api/v1/chef/days/${testState.orderAIdSeninDayId}/ready`, {});
      expect(res.status).toBe(401);
    });

    it('peran bukan CHEF -> 403', async () => {
      const res = await postAuth(
        `/api/v1/chef/days/${testState.orderAIdSeninDayId}/ready`,
        {},
        testState.userAAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('CHEF tandai IN_PRODUCTION -> READY (200), status berubah di DB + status_log', async () => {
      const dayId = testState.orderAIdSeninDayId;
      if (!dayId) throw new Error('orderAIdSeninDayId tidak tersedia');
      const res = await postAuth(`/api/v1/chef/days/${dayId}/ready`, {}, testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { id: string; dayOfWeek: number; status: string };
      expect(body.id).toBe(dayId);
      expect(body.dayOfWeek).toBe(1);
      expect(body.status).toBe('READY');

      const od = await db.orderDay.findUnique({ where: { id: dayId } });
      if (!od) throw new Error('order day tidak ditemukan');
      expect(od.status).toBe('READY');

      const log = await db.statusLog.findFirst({
        where: { entityType: 'OrderDay', entityId: dayId, newStatus: 'READY' },
        orderBy: { changedAt: 'desc' },
      });
      expect(log).not.toBeNull();
      if (!log) throw new Error('status log tidak ditemukan');
      expect(log.userId).toBeTruthy();
    });

    it('CHEF tandai SCHEDULED langsung -> READY (200) tanpa mulai masak, status berubah + status_log', async () => {
      const dayId = testState.orderDSeninDayId;
      if (!dayId) throw new Error('orderDSeninDayId tidak tersedia');
      const res = await postAuth(
        `/api/v1/chef/days/${dayId}/ready`,
        {},
        testState.chefAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; dayOfWeek: number; status: string };
      expect(body.id).toBe(dayId);
      expect(body.status).toBe('READY');

      const od = await db.orderDay.findUnique({ where: { id: dayId } });
      expect(od?.status).toBe('READY');

      const log = await db.statusLog.findFirst({
        where: { entityType: 'OrderDay', entityId: dayId, oldStatus: 'SCHEDULED', newStatus: 'READY' },
        orderBy: { changedAt: 'desc' },
      });
      expect(log).not.toBeNull();
    });

    it('order day yang sudah READY ditandai READY lagi -> 409', async () => {
      const res = await postAuth(
        `/api/v1/chef/days/${testState.orderAIdSeninDayId}/ready`,
        {},
        testState.chefAccessToken,
      );
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');
    });

    it('order day milik order PENDING_PAYMENT -> 403 (chef tidak sentuh belum lunas)', async () => {
      const res = await postAuth(
        `/api/v1/chef/days/${testState.orderCSeninDayId}/ready`,
        {},
        testState.chefAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('order day id yang tidak ada -> 404', async () => {
      const res = await postAuth(
        '/api/v1/chef/days/day-id-yang-tidak-ada/ready',
        {},
        testState.chefAccessToken,
      );
      expect(res.status).toBe(404);
      expect((res.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
    });
  });

  describe('POST /chef/days/:id/start + rekap tanpa CANCEL_PENDING', () => {
    const START_DATE = '2027-03-01'; // Senin pada minggu 2027-03-01 .. 2027-03-07
    const WEEK_START = new Date('2027-03-01T00:00:00Z');
    const WEEK_END = new Date('2027-03-07T23:59:59Z');
    const ids = {
      success: '',
      inProduction: '',
      concurrent: '',
      refundOrder: '',
      refundDay: '',
    };

    async function createPaidDay(
      userId: string,
      packageId: string,
      status: 'SCHEDULED' | 'IN_PRODUCTION',
      withPayment: boolean,
    ): Promise<{ orderId: string; dayId: string }> {
      const order = await db.order.create({
        data: {
          userId,
          weeklyPackageId: packageId,
          status: 'PAID',
          totalAmount: 35000,
          deliveryFee: 0,
          weekStart: WEEK_START,
          weekEnd: WEEK_END,
          orderDays: {
            create: { dayOfWeek: 1, mealSlot: 'LUNCH', status, dayPrice: 35000, deliveryFee: 0 },
          },
        },
        include: { orderDays: true },
      });
      if (withPayment) {
        await db.payment.create({
          data: {
            orderId: order.id,
            method: 'QRIS',
            status: 'PAID',
            amount: 35000,
            providerRef: `chef-test-ref-${order.id}`,
            paidAt: new Date(),
          },
        });
      }
      return { orderId: order.id, dayId: order.orderDays[0].id };
    }

    async function recapSessions(): Promise<Array<{ orderDayId: string; status: string }>> {
      const res = await getAuth(`/api/v1/chef/recap?date=${START_DATE}`, testState.chefAccessToken);
      expect(res.status).toBe(200);
      return (res.body as { sessions: Array<{ orderDayId: string; status: string }> }).sessions;
    }

    beforeAll(async () => {
      const userA = await db.user.findUnique({ where: { email: USER_A_EMAIL } });
      if (!userA) throw new Error('User A tidak ditemukan');
      const pkg = await db.weeklyPackage.create({
        data: {
          id: 'chef-test-start-package',
          name: 'chef-test-start-paket',
          price: 35000,
          isPublished: true,
          weekStart: WEEK_START,
          weekEnd: WEEK_END,
          deliveryDays: 6,
          packageDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                price: 35000,
                menuName: 'Menu Senin Siang',
                packageItems: { create: [{ menuItemName: 'Nasi putih', itemPrice: 10000 }] },
              },
            ],
          },
        },
      });
      ids.success = (await createPaidDay(userA.id, pkg.id, 'SCHEDULED', false)).dayId;
      ids.inProduction = (await createPaidDay(userA.id, pkg.id, 'IN_PRODUCTION', false)).dayId;
      ids.concurrent = (await createPaidDay(userA.id, pkg.id, 'SCHEDULED', false)).dayId;
      const refundOrder = await createPaidDay(userA.id, pkg.id, 'SCHEDULED', true);
      ids.refundOrder = refundOrder.orderId;
      ids.refundDay = refundOrder.dayId;
    });

    it('tanpa token -> 401', async () => {
      const res = await postAuth(`/api/v1/chef/days/${ids.success}/start`, {});
      expect(res.status).toBe(401);
    });

    it('peran USER, ADMIN, COURIER -> 403', async () => {
      for (const token of [testState.userAAccessToken, testState.adminAccessToken, testState.courierAccessToken]) {
        const res = await postAuth(`/api/v1/chef/days/${ids.success}/start`, {}, token);
        expect(res.status).toBe(403);
        expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
      }
      const od = await db.orderDay.findUnique({ where: { id: ids.success } });
      expect(od?.status).toBe('SCHEDULED');
    });

    it('id tidak ada -> 404', async () => {
      const res = await postAuth('/api/v1/chef/days/day-id-yang-tidak-ada/start', {}, testState.chefAccessToken);
      expect(res.status).toBe(404);
      expect((res.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
    });

    it('order belum PAID -> 403', async () => {
      const res = await postAuth(
        `/api/v1/chef/days/${testState.orderCSeninDayId}/start`,
        {},
        testState.chefAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('CHEF start SCHEDULED -> IN_PRODUCTION (200) + status log oleh chef', async () => {
      const res = await postAuth(`/api/v1/chef/days/${ids.success}/start`, {}, testState.chefAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { id: string; status: string };
      expect(body.id).toBe(ids.success);
      expect(body.status).toBe('IN_PRODUCTION');

      const od = await db.orderDay.findUnique({ where: { id: ids.success } });
      expect(od?.status).toBe('IN_PRODUCTION');

      const chef = await db.user.findUnique({ where: { email: CHEF_EMAIL } });
      const log = await db.statusLog.findFirst({
        where: { entityType: 'OrderDay', entityId: ids.success, newStatus: 'IN_PRODUCTION' },
      });
      if (!log || !chef) throw new Error('status log atau chef tidak ditemukan');
      expect(log.userId).toBe(chef.id);
      expect(log.oldStatus).toBe('SCHEDULED');
    });

    it('start pada status selain SCHEDULED (IN_PRODUCTION) -> 409', async () => {
      const res = await postAuth(`/api/v1/chef/days/${ids.inProduction}/start`, {}, testState.chefAccessToken);
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');
    });

    it('start dua kali bersamaan -> hanya satu sukses', async () => {
      const [r1, r2] = await Promise.all([
        postAuth(`/api/v1/chef/days/${ids.concurrent}/start`, {}, testState.chefAccessToken),
        postAuth(`/api/v1/chef/days/${ids.concurrent}/start`, {}, testState.chefAccessToken),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      const logs = await db.statusLog.count({
        where: { entityType: 'OrderDay', entityId: ids.concurrent, newStatus: 'IN_PRODUCTION' },
      });
      expect(logs).toBe(1);
    });

    it('CANCEL_PENDING tidak muncul di rekap; ditolak admin -> SCHEDULED dan muncul lagi', async () => {
      const before = await recapSessions();
      const seen = before.find((s) => s.orderDayId === ids.refundDay);
      expect(seen?.status).toBe('SCHEDULED');

      const cancel = await postAuth(
        `/api/v1/orders/${ids.refundOrder}/days/${ids.refundDay}/cancel`,
        { reason: 'Batal untuk uji rekap' },
        testState.userAAccessToken,
      );
      expect(cancel.status).toBe(201);
      const refundId = (cancel.body as { id: string }).id;

      const pending = await recapSessions();
      expect(pending.some((s) => s.orderDayId === ids.refundDay)).toBe(false);

      const reject = await request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId, action: 'REJECT', rejectionReason: 'Ditolak untuk uji' },
        { Authorization: `Bearer ${testState.adminAccessToken}` },
      );
      expect(reject.status).toBe(200);

      const od = await db.orderDay.findUnique({ where: { id: ids.refundDay } });
      expect(od?.status).toBe('SCHEDULED');
      const after = await recapSessions();
      const back = after.find((s) => s.orderDayId === ids.refundDay);
      expect(back?.status).toBe('SCHEDULED');
    });
  });
});

