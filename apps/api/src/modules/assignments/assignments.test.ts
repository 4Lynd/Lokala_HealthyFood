import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { DeliveryReportResponseSchema } from '@lokala/shared';
import { hashPassword } from '../../lib/auth';
import { PROOF_DIR, saveProofPhoto } from '../courier/trips/proof-storage';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'assign-test-admin@example.com';
const USER_EMAIL = 'assign-test-user@example.com';
const CHEF_EMAIL = 'assign-test-chef@example.com';
const COURIER_EMAIL = 'assign-test-courier@example.com';
const TEST_PASSWORD = 'TestPassword123!';

interface TestState {
  adminAccessToken?: string;
  userAccessToken?: string;
  chefAccessToken?: string;
  courierAccessToken?: string;
  courierId?: string;
  adminId?: string;
  orderPaidDayId?: string;
  orderPendingDayId?: string;
  orderCancelledDayId?: string;
  orderCancelPendingDayId?: string;
  assignmentId?: string;
}

const testState: TestState = {};

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.courierAssignment.deleteMany({});
  await db.tripStop.deleteMany({});
  await db.trip.deleteMany({});
  await db.orderDay.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'assign-test-' } } } });
  await db.order.deleteMany({ where: { weeklyPackageId: { startsWith: 'assign-test-' } } });
  await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: { startsWith: 'assign-test-' } } } });
  await db.packageDay.deleteMany({ where: { weeklyPackageId: { startsWith: 'assign-test-' } } });
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'assign-test-' } } });
  await db.address.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.auditLog.deleteMany({ where: { action: { in: ['ASSIGNMENT_CREATE', 'ASSIGNMENT_UPDATE'] } } });
  await db.statusLog.deleteMany({});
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

async function postAuth(path: string, body: unknown, token?: string) {
  return request('POST', path, body, token ? { Authorization: `Bearer ${token}` } : {});
}

async function patchAuth(path: string, body: unknown, token?: string) {
  return request('PATCH', path, body, token ? { Authorization: `Bearer ${token}` } : {});
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

function makeUsers() {
  return [
    { email: ADMIN_EMAIL, role: 'ADMIN' as const },
    { email: USER_EMAIL, role: 'USER' as const },
    { email: CHEF_EMAIL, role: 'CHEF' as const },
    { email: COURIER_EMAIL, role: 'COURIER' as const },
  ];
}

describe('Admin assignments (M8)', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([ADMIN_EMAIL, USER_EMAIL, CHEF_EMAIL, COURIER_EMAIL]);

    const passwordHash = await hashPassword(TEST_PASSWORD);
    for (const u of makeUsers()) {
      await db.user.create({ data: { email: u.email, passwordHash, role: u.role, isActive: true } });
    }

    const tokens: Record<string, string> = {};
    for (const email of [ADMIN_EMAIL, USER_EMAIL, CHEF_EMAIL, COURIER_EMAIL]) {
      const res = await login(email, TEST_PASSWORD);
      expect(res.status).toBe(200);
      tokens[email] = (res.body as { accessToken: string }).accessToken;
    }
    testState.adminAccessToken = tokens[ADMIN_EMAIL];
    testState.userAccessToken = tokens[USER_EMAIL];
    testState.chefAccessToken = tokens[CHEF_EMAIL];
    testState.courierAccessToken = tokens[COURIER_EMAIL];

    const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL } });
    const courier = await db.user.findUnique({ where: { email: COURIER_EMAIL } });
    if (!admin || !courier) throw new Error('Admin atau courier tidak ditemukan');
    testState.adminId = admin.id;
    testState.courierId = courier.id;

    const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
    if (!user) throw new Error('User tidak ditemukan');

    await db.address.create({
      data: {
        userId: user.id,
        label: 'Rumah',
        street: 'Jl. Mawar No. 1',
        city: 'Jakarta',
        postalCode: '10000',
        latitude: -6.21,
        longitude: 106.81,
        isDefault: true,
      },
    });

    // Paket mingguan
    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'assign-test-package-001',
        name: 'assign-test-paket',
        price: 35000,
        isPublished: true,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        deliveryDays: 7,
        packageDays: {
          create: [
            {
              dayOfWeek: 1,
              menuName: 'Menu Senin',
              packageItems: { create: [{ menuItemName: 'Nasi putih', itemPrice: 10000 }] },
            },
          ],
        },
      },
    });

    // Setting depot, sektor, kapasitas (dibutuhkan generate)
    await db.setting.upsert({
      where: { key: 'depot' },
      update: {},
      create: {
        key: 'depot',
        value: { name: 'Dapur Test', latitude: -6.2088, longitude: 106.8456 },
        description: 'Titik dapur untuk test',
      },
    });
    await db.setting.upsert({
      where: { key: 'zone_sector_count' },
      update: {},
      create: { key: 'zone_sector_count', value: 4, description: 'Sektor untuk test' },
    });
    await db.setting.upsert({
      where: { key: 'default_courier_capacity' },
      update: {},
      create: { key: 'default_courier_capacity', value: 20, description: 'Kapasitas untuk test' },
    });

    // Order PAID dengan order day SCHEDULED (harus masuk assign)
    const orderPaid = await db.order.create({
      data: {
        userId: user.id,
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
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderPaidDayId = orderPaid.orderDays[0].id;

    // Order PENDING_PAYMENT dengan order day SCHEDULED (tidak boleh masuk)
    const orderPending = await db.order.create({
      data: {
        userId: user.id,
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
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderPendingDayId = orderPending.orderDays[0].id;

    // Order PAID dengan order day CANCELLED (tidak boleh masuk)
    const orderCancelled = await db.order.create({
      data: {
        userId: user.id,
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
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderCancelledDayId = orderCancelled.orderDays[0].id;

    // Order PAID dengan order day CANCEL_PENDING (tidak boleh masuk)
    const orderCancelPending = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 35000,
        deliveryFee: 0,
        weekStart: new Date('2026-12-07T00:00:00Z'),
        weekEnd: new Date('2026-12-13T23:59:59Z'),
        orderDays: {
          create: {
            dayOfWeek: 1,
            status: 'CANCEL_PENDING',
            dayPrice: 35000,
            deliveryFee: 0,
          },
        },
      },
      include: { orderDays: true },
    });
    testState.orderCancelPendingDayId = orderCancelPending.orderDays[0].id;

    // Order PAID tanpa alamat (unassignable)
    const userNoAddress = await db.user.create({
      data: {
        email: 'assign-test-user-noaddr@example.com',
        passwordHash,
        role: 'USER',
        isActive: true,
      },
    });
    await db.order.create({
      data: {
        userId: userNoAddress.id,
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
          },
        },
      },
      include: { orderDays: true },
    });
  });

  afterAll(async () => {
    await cleanupEmails([
      ADMIN_EMAIL,
      USER_EMAIL,
      CHEF_EMAIL,
      COURIER_EMAIL,
      'assign-test-user-noaddr@example.com',
    ]);
    await db.$disconnect();
  });

  describe('POST /admin/assignments/generate', () => {
    it('tanpa token -> 401', async () => {
      const res = await postAuth('/api/v1/admin/assignments/generate', { date: '2026-12-07' });
      expect(res.status).toBe(401);
    });

    it('peran USER -> 403', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.userAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('peran CHEF -> 403', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.chefAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('peran COURIER -> 403', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.courierAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('tanpa body date -> 400', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        {},
        testState.adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('format date salah -> 400', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '07-12-2026' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('tanggal tanpa order -> 200 hasil kosong', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-20' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        date: string;
        totalAssignable: number;
        totalUnassignable: number;
        assignments: unknown[];
      };
      expect(body.date).toBe('2026-12-20');
      expect(body.totalAssignable).toBe(0);
      expect(body.totalUnassignable).toBe(0);
      expect(body.assignments).toEqual([]);
    });

    it('hanya order PAID yang masuk (PENDING/CANCELLED/CANCEL_PENDING diabaikan)', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        date: string;
        totalAssignable: number;
        totalUnassignable: number;
        assignments: Array<{
          id: string;
          orderDayId: string;
          courierId: string;
          unassignable: boolean;
          courierEmail: string | null;
        }>;
      };
      expect(body.date).toBe('2026-12-07');
      // Hanya orderPaidDayId (1 assignable) + order no-address (1 unassignable)
      expect(body.totalAssignable).toBe(1);
      expect(body.totalUnassignable).toBe(1);

      const assignable = body.assignments.find((a) => a.orderDayId === testState.orderPaidDayId);
      expect(assignable).toBeDefined();
      expect(assignable?.unassignable).toBe(false);
      expect(assignable?.courierId).toBeDefined();
      expect(assignable?.courierEmail).toBeDefined();

      // PENDING, CANCELLED, CANCEL_PENDING tidak boleh ada
      expect(body.assignments.find((a) => a.orderDayId === testState.orderPendingDayId)).toBeUndefined();
      expect(body.assignments.find((a) => a.orderDayId === testState.orderCancelledDayId)).toBeUndefined();
      expect(body.assignments.find((a) => a.orderDayId === testState.orderCancelPendingDayId)).toBeUndefined();

      testState.assignmentId = assignable?.id;
    });

    it('generate dua kali tanggal sama tidak menggandakan penugasan', async () => {
      const res1 = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.adminAccessToken,
      );
      expect(res1.status).toBe(200);

      const res2 = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.adminAccessToken,
      );
      expect(res2.status).toBe(200);

      const order = await db.order.findUnique({
        where: { id: (await db.orderDay.findUnique({ where: { id: testState.orderPaidDayId } }))?.orderId ?? '' },
      });
      if (!order) throw new Error('Order tidak ditemukan');
      const count = await db.courierAssignment.count({ where: { orderId: order.id } });
      expect(count).toBe(1);
    });

    it('order tanpa alamat default/koordinat masuk unassignable, bukan error', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        totalUnassignable: number;
        assignments: Array<{ orderDayId: string; unassignable: boolean; reason: string | null }>;
      };
      const unassignable = body.assignments.filter((a) => a.unassignable);
      expect(unassignable.length).toBeGreaterThan(0);
      const noAddr = unassignable.find((a) => a.reason?.includes('Alamat'));
      expect(noAddr).toBeDefined();
    });
  });

  describe('PATCH /admin/assignments/:id', () => {
    it('tanpa token -> 401', async () => {
      const res = await patchAuth('/api/v1/admin/assignments/some-id', { courierId: testState.courierId });
      expect(res.status).toBe(401);
    });

    it('peran USER -> 403', async () => {
      const res = await patchAuth(
        '/api/v1/admin/assignments/some-id',
        { courierId: testState.courierId },
        testState.userAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });

    it('id tidak ada -> 404', async () => {
      const res = await patchAuth(
        '/api/v1/admin/assignments/assignment-id-tidak-ada',
        { courierId: testState.courierId },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(404);
      expect((res.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
    });

    it('PATCH pindah kurir ke COURIER valid -> 200 + audit log', async () => {
      const order = await db.order.findUnique({
        where: { id: (await db.orderDay.findUnique({ where: { id: testState.orderPaidDayId } }))?.orderId ?? '' },
      });
      if (!order) throw new Error('Order tidak ditemukan');
      const assignment = await db.courierAssignment.findFirst({ where: { orderId: order.id } });
      if (!assignment) throw new Error('Assignment tidak ditemukan');
      const assignmentId = assignment.id;

      const res = await patchAuth(
        `/api/v1/admin/assignments/${assignmentId}`,
        { courierId: testState.courierId },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; courierId: string; isManual: boolean };
      expect(body.id).toBe(assignmentId);
      expect(body.courierId).toBe(testState.courierId);
      expect(body.isManual).toBe(true);

      const updated = await db.courierAssignment.findUnique({ where: { id: assignmentId } });
      expect(updated?.isManual).toBe(true);

      const log = await db.auditLog.findFirst({
        where: { entityType: 'CourierAssignment', entityId: assignmentId, action: 'ASSIGNMENT_UPDATE' },
        orderBy: { createdAt: 'desc' },
      });
      expect(log).not.toBeNull();
    });

    it('PATCH pindah kurir ke non-COURIER -> 400', async () => {
      const order = await db.order.findUnique({
        where: { id: (await db.orderDay.findUnique({ where: { id: testState.orderPaidDayId } }))?.orderId ?? '' },
      });
      if (!order) throw new Error('Order tidak ditemukan');
      const assignment = await db.courierAssignment.findFirst({ where: { orderId: order.id } });
      if (!assignment) throw new Error('Assignment tidak ditemukan');
      const assignmentId = assignment.id;

      const res = await patchAuth(
        `/api/v1/admin/assignments/${assignmentId}`,
        { courierId: testState.adminId },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('generate ulang tidak timpa edit manual', async () => {
      const order = await db.order.findUnique({
        where: { id: (await db.orderDay.findUnique({ where: { id: testState.orderPaidDayId } }))?.orderId ?? '' },
      });
      if (!order) throw new Error('Order tidak ditemukan');
      const assignment = await db.courierAssignment.findFirst({ where: { orderId: order.id } });
      if (!assignment) throw new Error('Assignment tidak ditemukan');
      const assignmentId = assignment.id;

      // Pindah ke courier lain dan tandai manual
      await db.courierAssignment.update({
        where: { id: assignmentId },
        data: { courierId: testState.courierId, isManual: true },
      });

      // Generate ulang tanggal yang sama
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: '2026-12-07' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);

      const updated = await db.courierAssignment.findUnique({ where: { id: assignmentId } });
      expect(updated?.isManual).toBe(true);
      // courierId masih sama (tidak ditimpa)
      expect(updated?.courierId).toBe(testState.courierId);
    });
  });

  describe('Penugasan per sesi & kapasitas per jadwal', () => {
    const SLOT_DATE = '2026-12-14'; // Senin pada minggu 2026-12-14 .. 2026-12-20
    let lunchDayId = '';
    let dinnerDayId = '';

    async function setCapacity(value: number) {
      await db.setting.upsert({
        where: { key: 'default_courier_capacity' },
        update: { value },
        create: { key: 'default_courier_capacity', value, description: 'Kapasitas untuk test' },
      });
    }

    beforeAll(async () => {
      await setCapacity(20);

      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      const pkg = await db.weeklyPackage.create({
        data: {
          id: 'assign-test-slot-package',
          name: 'assign-test-slot-paket',
          price: 35000,
          isPublished: true,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-20T23:59:59Z'),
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
              {
                dayOfWeek: 1,
                mealSlot: 'DINNER',
                price: 40000,
                menuName: 'Menu Senin Malam',
                packageItems: { create: [{ menuItemName: 'Nasi putih', itemPrice: 10000 }] },
              },
            ],
          },
        },
      });

      const lunchOrder = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 35000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-20T23:59:59Z'),
          orderDays: {
            create: {
              dayOfWeek: 1,
              mealSlot: 'LUNCH',
              quantity: 1,
              status: 'SCHEDULED',
              dayPrice: 35000,
              deliveryFee: 0,
            },
          },
        },
        include: { orderDays: true },
      });
      lunchDayId = lunchOrder.orderDays[0].id;

      const dinnerOrder = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 120000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-20T23:59:59Z'),
          orderDays: {
            create: {
              dayOfWeek: 1,
              mealSlot: 'DINNER',
              quantity: 3,
              status: 'SCHEDULED',
              dayPrice: 40000,
              deliveryFee: 0,
            },
          },
        },
        include: { orderDays: true },
      });
      dinnerDayId = dinnerOrder.orderDays[0].id;
    });

    it('satu sesi = satu penugasan; 3 box tetap 1 stop dan LUNCH/DINNER terpisah', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: SLOT_DATE },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        totalAssignable: number;
        totalUnassignable: number;
        totalBoxes: number;
        assignments: Array<{
          id: string;
          orderDayId: string;
          courierId: string;
          mealSlot: string;
          quantity: number;
          unassignable: boolean;
        }>;
      };
      expect(body.totalAssignable).toBe(2);
      expect(body.totalUnassignable).toBe(0);
      // 1 box LUNCH + 3 box DINNER.
      expect(body.totalBoxes).toBe(4);

      const lunch = body.assignments.find((a) => a.orderDayId === lunchDayId);
      const dinner = body.assignments.find((a) => a.orderDayId === dinnerDayId);
      if (!lunch || !dinner) throw new Error('Penugasan sesi tidak lengkap');
      expect(lunch.mealSlot).toBe('LUNCH');
      expect(lunch.quantity).toBe(1);
      expect(lunch.unassignable).toBe(false);
      expect(dinner.mealSlot).toBe('DINNER');
      // 3 box tetap satu stop (satu penugasan).
      expect(dinner.quantity).toBe(3);
      // Kurir yang sama memegang LUNCH dan DINNER sebagai dua penugasan.
      expect(lunch.courierId).toBe(dinner.courierId);
      expect(lunch.id).not.toBe(dinner.id);
    });

    it('generate dengan slot hanya memproses sesi tersebut', async () => {
      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: SLOT_DATE, slot: 'DINNER' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { assignments: Array<{ mealSlot: string }> };
      expect(body.assignments.length).toBeGreaterThan(0);
      for (const item of body.assignments) {
        expect(item.mealSlot).toBe('DINNER');
      }
    });

    it('kapasitas per jadwal: LUNCH penuh tidak menghalangi DINNER', async () => {
      await setCapacity(1);

      // Order LUNCH kedua pada tanggal yang sama.
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: 'assign-test-slot-package',
          status: 'PAID',
          totalAmount: 35000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-20T23:59:59Z'),
          orderDays: {
            create: {
              dayOfWeek: 1,
              mealSlot: 'LUNCH',
              quantity: 1,
              status: 'SCHEDULED',
              dayPrice: 35000,
              deliveryFee: 0,
            },
          },
        },
      });

      const res = await postAuth(
        '/api/v1/admin/assignments/generate',
        { date: SLOT_DATE },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as {
        totalAssignable: number;
        totalUnassignable: number;
        assignments: Array<{
          orderDayId: string;
          mealSlot: string;
          unassignable: boolean;
          reason: string | null;
        }>;
      };
      // 2 stop LUNCH + 1 stop DINNER layak ditugaskan; satu LUNCH tidak kebagian.
      expect(body.totalAssignable).toBe(3);
      expect(body.totalUnassignable).toBe(1);

      const dinner = body.assignments.find((a) => a.orderDayId === dinnerDayId);
      if (!dinner) throw new Error('Penugasan DINNER tidak ditemukan');
      expect(dinner.unassignable).toBe(false);

      const overflow = body.assignments.filter(
        (a) => a.mealSlot === 'LUNCH' && a.unassignable,
      );
      expect(overflow.length).toBe(1);
      expect(overflow[0].reason).toContain('Kapasitas kurir penuh');

      await setCapacity(20);
    });

    it('chef dan assignments memberi tanggal WIB yang sama untuk OrderDay yang sama (lintas tengah malam)', async () => {
      const CHEF_EMAIL = 'assign-test-chef-sync@example.com';
      await cleanupEmails([CHEF_EMAIL]);
      const { hashPassword } = await import('../../lib/auth');
      const passwordHash = await hashPassword(TEST_PASSWORD);
      await db.user.create({
        data: { email: CHEF_EMAIL, passwordHash, role: 'CHEF' },
      });

      const chefLogin = await login(CHEF_EMAIL, TEST_PASSWORD);
      const chefToken = (chefLogin.body as { accessToken: string }).accessToken;

      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      // 2026-12-20T17:00:00Z = Senin 2026-12-21 00:00 WIB -> dayOfWeek 2 = Selasa 2026-12-22 WIB.
      const syncPkg = await db.weeklyPackage.create({
        data: {
          name: 'assign-test-sync-pkg',
          price: 50000,
          isPublished: true,
          weekStart: new Date('2026-12-20T17:00:00.000Z'),
          weekEnd: new Date('2026-12-27T16:59:59.000Z'),
          deliveryDays: 6,
          packageDays: {
            create: [{ dayOfWeek: 2, mealSlot: 'LUNCH', price: 50000, menuName: 'Selasa Siang' }],
          },
        },
      });
      const syncOrder = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: syncPkg.id,
          status: 'PAID',
          totalAmount: 50000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-20T17:00:00.000Z'),
          weekEnd: new Date('2026-12-27T16:59:59.000Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 2,
                mealSlot: 'LUNCH',
                quantity: 1,
                status: 'SCHEDULED',
                dayPrice: 50000,
                deliveryFee: 0,
              },
            ],
          },
        },
        include: { orderDays: true },
      });
      const syncDayId = syncOrder.orderDays[0].id;

      try {
        const chefRes = await request('GET', '/api/v1/chef/recap?date=2026-12-22', undefined, {
          Authorization: `Bearer ${chefToken}`,
        });
        expect(chefRes.status).toBe(200);
        const chefBody = chefRes.body as {
          date: string;
          sessions: Array<{ orderDayId: string }>;
        };
        expect(chefBody.date).toBe('2026-12-22');
        expect(chefBody.sessions.some((s) => s.orderDayId === syncDayId)).toBe(true);

        const assignRes = await postAuth(
          '/api/v1/admin/assignments/generate',
          { date: '2026-12-22' },
          testState.adminAccessToken,
        );
        expect(assignRes.status).toBe(200);
        const assignBody = assignRes.body as {
          date: string;
          assignments: Array<{ orderDayId: string }>;
        };
        expect(assignBody.date).toBe('2026-12-22');
        expect(assignBody.assignments.some((a) => a.orderDayId === syncDayId)).toBe(true);
      } finally {
        await db.courierAssignment.deleteMany({ where: { orderDayId: syncDayId } });
        await db.order.delete({ where: { id: syncOrder.id } });
        await db.weeklyPackage.delete({ where: { id: syncPkg.id } });
        await cleanupEmails([CHEF_EMAIL]);
      }
    });

    afterAll(async () => {
      await setCapacity(20);
    });
  });

  describe('GET /admin/assignments', () => {
    it('menolak tanpa token (401) dan peran selain ADMIN (403)', async () => {
      const unauth = await request('GET', '/api/v1/admin/assignments?date=2026-12-07');
      expect(unauth.status).toBe(401);

      const forbidden = await request(
        'GET',
        '/api/v1/admin/assignments?date=2026-12-07',
        undefined,
        testState.userAccessToken ? { Authorization: `Bearer ${testState.userAccessToken}` } : {},
      );
      expect(forbidden.status).toBe(403);
    });

    it('menolak parameter tanggal tidak valid (400)', async () => {
      const badDate = await request(
        'GET',
        '/api/v1/admin/assignments?date=07-12-2026',
        undefined,
        testState.adminAccessToken ? { Authorization: `Bearer ${testState.adminAccessToken}` } : {},
      );
      expect(badDate.status).toBe(400);
    });

    it('mengembalikan daftar penugasan, unassignable, dan jarak lurus dari dapur (200)', async () => {
      const { AssignmentListResponseSchema } = await import('@lokala/shared');
      const LIST_DATE = '2026-12-28'; // Senin 2026-12-28 WIB

      const passwordHash = await hashPassword(TEST_PASSWORD);
      const withAddrEmail = 'assign-list-solo@example.com';
      const noAddrEmail = 'assign-list-noaddr@example.com';
      await cleanupEmails([withAddrEmail, noAddrEmail]);
      const withAddrUser = await db.user.create({
        data: { email: withAddrEmail, passwordHash, role: 'USER', isActive: true },
      });
      const noAddrUser = await db.user.create({
        data: { email: noAddrEmail, passwordHash, role: 'USER', isActive: true },
      });

      const createdAddress = await db.address.create({
        data: {
          userId: withAddrUser.id,
          label: 'Rumah Solo',
          street: 'Jl. Slamet Riyadi No. 12',
          city: 'Surakarta',
          postalCode: '57111',
          latitude: -7.57,
          longitude: 110.82,
          isDefault: true,
        },
      });

      await db.setting.upsert({
        where: { key: 'depot' },
        update: {
          value: {
            name: 'Dapur Surakarta',
            address: 'Jl. Slamet Riyadi No. 200, Surakarta',
            latitude: -7.5666,
            longitude: 110.8282,
          },
        },
        create: {
          key: 'depot',
          value: {
            name: 'Dapur Surakarta',
            address: 'Jl. Slamet Riyadi No. 200, Surakarta',
            latitude: -7.5666,
            longitude: 110.8282,
          },
          description: 'Titik dapur untuk test',
        },
      });

      const listPkg = await db.weeklyPackage.create({
        data: {
          name: 'assign-test-list-pkg',
          price: 45000,
          isPublished: true,
          weekStart: new Date('2026-12-28T00:00:00Z'),
          weekEnd: new Date('2027-01-03T23:59:59Z'),
          deliveryDays: 6,
          packageDays: {
            create: [{ dayOfWeek: 1, mealSlot: 'LUNCH', price: 45000, menuName: 'Senin Siang' }],
          },
        },
      });

      const paidWithAddr = await db.order.create({
        data: {
          userId: withAddrUser.id,
          weeklyPackageId: listPkg.id,
          status: 'PAID',
          totalAmount: 45000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-28T00:00:00Z'),
          weekEnd: new Date('2027-01-03T23:59:59Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                quantity: 2,
                status: 'SCHEDULED',
                dayPrice: 45000,
                deliveryFee: 0,
              },
            ],
          },
        },
        include: { orderDays: true },
      });
      const paidDayId = paidWithAddr.orderDays[0]?.id ?? '';

      const paidNoAddr = await db.order.create({
        data: {
          userId: noAddrUser.id,
          weeklyPackageId: listPkg.id,
          status: 'PAID',
          totalAmount: 45000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-28T00:00:00Z'),
          weekEnd: new Date('2027-01-03T23:59:59Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                quantity: 1,
                status: 'SCHEDULED',
                dayPrice: 45000,
                deliveryFee: 0,
              },
            ],
          },
        },
      });

      try {
        // Sebelum generate: 1 belum ditugaskan (totalUnassigned >= 1) + 1 tanpa alamat (totalUnassignable >= 1)
        const beforeGen = await request(
          'GET',
          `/api/v1/admin/assignments?date=${LIST_DATE}&slot=LUNCH`,
          undefined,
          testState.adminAccessToken
            ? { Authorization: `Bearer ${testState.adminAccessToken}` }
            : {},
        );
        expect(beforeGen.status).toBe(200);
        const parsedBefore = AssignmentListResponseSchema.safeParse(beforeGen.body);
        expect(parsedBefore.success).toBe(true);
        if (parsedBefore.success) {
          expect(parsedBefore.data.totalUnassigned).toBeGreaterThanOrEqual(1);
          expect(parsedBefore.data.totalUnassignable).toBeGreaterThanOrEqual(1);
        }

        const genRes = await postAuth(
          '/api/v1/admin/assignments/generate',
          { date: LIST_DATE, slot: 'LUNCH' },
          testState.adminAccessToken,
        );
        expect(genRes.status).toBe(200);

        const res = await request(
          'GET',
          `/api/v1/admin/assignments?date=${LIST_DATE}&slot=LUNCH`,
          undefined,
          testState.adminAccessToken
            ? { Authorization: `Bearer ${testState.adminAccessToken}` }
            : {},
        );
        expect(res.status).toBe(200);
        const parsed = AssignmentListResponseSchema.safeParse(res.body);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
          expect(parsed.data.date).toBe(LIST_DATE);
          expect(parsed.data.totalAssigned).toBeGreaterThanOrEqual(1);
          expect(parsed.data.totalUnassignable).toBeGreaterThanOrEqual(1);
          const assignedItem = parsed.data.assignments.find(
            (item) => item.orderDayId === paidDayId,
          );
          expect(assignedItem?.assigned).toBe(true);
          expect(assignedItem?.city).toBe('Surakarta');
          expect(assignedItem?.distanceKm).not.toBeNull();
        }
      } finally {
        await db.courierAssignment.deleteMany({ where: { orderDayId: paidDayId } });
        await db.order.deleteMany({ where: { id: { in: [paidWithAddr.id, paidNoAddr.id] } } });
        await db.weeklyPackage.deleteMany({ where: { id: listPkg.id } });
        await db.address.deleteMany({ where: { id: createdAddress.id } });
        await db.user.deleteMany({ where: { id: { in: [withAddrUser.id, noAddrUser.id] } } });
      }
    });
  });

  describe('GET /admin/assignments/reports & proof photo', () => {
    it('menolak 401 tanpa token, 403 non-admin, dan 400 tanggal tidak valid', async () => {
      const unauth = await request('GET', '/api/v1/admin/assignments/reports?date=2026-12-28');
      expect(unauth.status).toBe(401);

      const nonAdmin = await request(
        'GET',
        '/api/v1/admin/assignments/reports?date=2026-12-28',
        undefined,
        testState.courierAccessToken
          ? { Authorization: `Bearer ${testState.courierAccessToken}` }
          : {},
      );
      expect(nonAdmin.status).toBe(403);

      const badDate = await request(
        'GET',
        '/api/v1/admin/assignments/reports?date=28-12-2026',
        undefined,
        testState.adminAccessToken ? { Authorization: `Bearer ${testState.adminAccessToken}` } : {},
      );
      expect(badDate.status).toBe(400);
    });

    it('memindahkan kiriman DELIVERED & FAILED dari penugasan aktif ke laporan pengiriman beserta foto bukti', async () => {
      const REPORT_DATE = '2026-12-29';
      const customerEmail = 'assign-report-customer@example.com';
      await cleanupEmails([customerEmail]);

      const customer = await db.user.create({
        data: {
          email: customerEmail,
          name: 'Pelanggan Laporan',
          passwordHash: await hashPassword(TEST_PASSWORD),
          role: 'USER',
        },
      });
      const addr = await db.address.create({
        data: {
          userId: customer.id,
          label: 'Rumah Laporan',
          street: 'Jl. Slamet Riyadi No. 10',
          city: 'Surakarta',
          postalCode: '57141',
          latitude: -7.5712,
          longitude: 110.8221,
          isDefault: true,
        },
      });
      const pkg = await db.weeklyPackage.create({
        data: {
          name: 'Paket Laporan Pengiriman',
          price: 100000,
          weekStart: new Date('2026-12-28T00:00:00Z'),
          weekEnd: new Date('2027-01-03T23:59:59Z'),
          isPublished: true,
        },
      });

      const order = await db.order.create({
        data: {
          userId: customer.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 100000,
          deliveryFee: 0,
          weekStart: new Date('2026-12-28T00:00:00Z'),
          weekEnd: new Date('2027-01-03T23:59:59Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 2,
                mealSlot: 'LUNCH',
                quantity: 2,
                status: 'DELIVERED',
                dayPrice: 50000,
                deliveryFee: 0,
              },
              {
                dayOfWeek: 2,
                mealSlot: 'DINNER',
                quantity: 1,
                status: 'FAILED',
                dayPrice: 50000,
                deliveryFee: 0,
              },
            ],
          },
        },
        include: { orderDays: true },
      });

      const deliveredDay = order.orderDays.find((d) => d.mealSlot === 'LUNCH');
      const failedDay = order.orderDays.find((d) => d.mealSlot === 'DINNER');
      expect(deliveredDay).toBeTruthy();
      expect(failedDay).toBeTruthy();
      if (!deliveredDay || !failedDay || !testState.courierId) return;

      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      const savedPhotoName = await saveProofPhoto('image/jpeg', jpegBytes);

      const tripLunch = await db.trip.create({
        data: {
          courierId: testState.courierId,
          date: new Date(`${REPORT_DATE}T00:00:00Z`),
          mealSlot: 'LUNCH',
          status: 'COMPLETED',
          selectedRoute: 'A',
          startedAt: new Date('2026-12-29T03:30:00Z'),
          completedAt: new Date('2026-12-29T04:15:00Z'),
        },
      });
      const tripDinner = await db.trip.create({
        data: {
          courierId: testState.courierId,
          date: new Date(`${REPORT_DATE}T00:00:00Z`),
          mealSlot: 'DINNER',
          status: 'COMPLETED',
          selectedRoute: 'B',
          startedAt: new Date('2026-12-29T08:30:00Z'),
          completedAt: new Date('2026-12-29T09:10:00Z'),
        },
      });

      const deliveredStop = await db.tripStop.create({
        data: {
          tripId: tripLunch.id,
          orderDayId: deliveredDay.id,
          stopOrder: 1,
          status: 'DELIVERED',
          quantity: 2,
          proofPhotoPath: savedPhotoName,
          deliveredAt: new Date('2026-12-29T04:10:00Z'),
        },
      });
      await db.tripStop.create({
        data: {
          tripId: tripDinner.id,
          orderDayId: failedDay.id,
          stopOrder: 1,
          status: 'FAILED',
          failedReason: 'Rumah terkunci dan penerima tidak dapat dihubungi',
          quantity: 1,
          deliveredAt: new Date('2026-12-29T09:05:00Z'),
        },
      });

      try {
        // 1. DELIVERED & FAILED tidak lagi muncul di GET /admin/assignments
        const activeRes = await request(
          'GET',
          `/api/v1/admin/assignments?date=${REPORT_DATE}`,
          undefined,
          testState.adminAccessToken
            ? { Authorization: `Bearer ${testState.adminAccessToken}` }
            : {},
        );
        expect(activeRes.status).toBe(200);
        const activeBody = activeRes.body as { assignments: Array<{ orderDayId: string }> };
        expect(activeBody.assignments.some((a) => a.orderDayId === deliveredDay.id)).toBe(false);
        expect(activeBody.assignments.some((a) => a.orderDayId === failedDay.id)).toBe(false);

        // 2. Muncul di GET /admin/assignments/reports
        const reportRes = await request(
          'GET',
          `/api/v1/admin/assignments/reports?date=${REPORT_DATE}`,
          undefined,
          testState.adminAccessToken
            ? { Authorization: `Bearer ${testState.adminAccessToken}` }
            : {},
        );
        expect(reportRes.status).toBe(200);
        const parsed = DeliveryReportResponseSchema.safeParse(reportRes.body);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
          expect(parsed.data.summary.totalDelivered).toBe(1);
          expect(parsed.data.summary.totalFailed).toBe(1);
          expect(parsed.data.summary.totalBoxesDelivered).toBe(2);
          expect(parsed.data.summary.totalBoxesFailed).toBe(1);
          expect(parsed.data.summary.totalCompletedTrips).toBe(2);

          const deliveredItem = parsed.data.items.find((i) => i.orderDayId === deliveredDay.id);
          expect(deliveredItem?.status).toBe('DELIVERED');
          expect(deliveredItem?.hasProofPhoto).toBe(true);
          expect(deliveredItem?.tripStatus).toBe('COMPLETED');
          expect(deliveredItem?.stopId).toBe(deliveredStop.id);

          const failedItem = parsed.data.items.find((i) => i.orderDayId === failedDay.id);
          expect(failedItem?.status).toBe('FAILED');
          expect(failedItem?.failedReason).toBe(
            'Rumah terkunci dan penerima tidak dapat dihubungi',
          );
          expect(failedItem?.hasProofPhoto).toBe(false);
        }

        // 3. Unduh foto bukti oleh ADMIN -> 200; non-ADMIN -> 403; stop tak ada -> 404
        const proofForbidden = await app.fetch(
          new Request(
            `http://localhost/api/v1/admin/assignments/reports/stops/${deliveredStop.id}/proof`,
            {
              method: 'GET',
              headers: testState.userAccessToken
                ? { Authorization: `Bearer ${testState.userAccessToken}` }
                : {},
            },
          ),
        );
        expect(proofForbidden.status).toBe(403);

        const proofMissing = await app.fetch(
          new Request(
            'http://localhost/api/v1/admin/assignments/reports/stops/stop-tidak-ada/proof',
            {
              method: 'GET',
              headers: testState.adminAccessToken
                ? { Authorization: `Bearer ${testState.adminAccessToken}` }
                : {},
            },
          ),
        );
        expect(proofMissing.status).toBe(404);

        const proofOk = await app.fetch(
          new Request(
            `http://localhost/api/v1/admin/assignments/reports/stops/${deliveredStop.id}/proof`,
            {
              method: 'GET',
              headers: testState.adminAccessToken
                ? { Authorization: `Bearer ${testState.adminAccessToken}` }
                : {},
            },
          ),
        );
        expect(proofOk.status).toBe(200);
        expect(proofOk.headers.get('content-type')).toBe('image/jpeg');
        const fetchedBytes = new Uint8Array(await proofOk.arrayBuffer());
        expect(fetchedBytes).toEqual(jpegBytes);
      } finally {
        await rm(join(PROOF_DIR, savedPhotoName), { force: true });
        await db.trip.deleteMany({ where: { id: { in: [tripLunch.id, tripDinner.id] } } });
        await db.order.deleteMany({ where: { id: order.id } });
        await db.weeklyPackage.deleteMany({ where: { id: pkg.id } });
        await db.address.deleteMany({ where: { id: addr.id } });
        await db.user.deleteMany({ where: { id: customer.id } });
      }
    });
  });
});