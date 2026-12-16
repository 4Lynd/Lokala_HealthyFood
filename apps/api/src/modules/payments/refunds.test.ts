import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { z } from 'zod';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const USER_EMAIL = 'refund-test-user@example.com';
const ADMIN_EMAIL = 'refund-test-admin@example.com';
const TEST_PASSWORD = 'TestPassword123!';

const testState: {
  userAAccessToken?: string;
  adminAccessToken?: string;
  packageId?: string;
  orderId?: string;
  dayId1?: string;
  dayId2?: string;
  refundId?: string;
} = {};

async function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json', ...headers } };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  const contentType = res.headers.get('content-type') ?? '';
  const parsed = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body: parsed, headers: res.headers };
}

async function postAuth(path: string, body: unknown, token?: string, headers?: Record<string, string>) {
  return request('POST', path, body, { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers });
}

async function patchAuth(path: string, body: unknown, token?: string) {
  return request('PATCH', path, body, token ? { Authorization: `Bearer ${token}` } : {});
}

async function getAuth(path: string, token?: string) {
  const h: Record<string, string> = {};
  if (token) h.Authorization = `Bearer ${token}`;
  return request('GET', path, undefined, h);
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.refundItem.deleteMany({});
  await db.refund.deleteMany({ where: { idempotencyKey: { startsWith: 'refund-test-' } } });
  await db.orderDay.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'refund-test-' } } } });
  await db.order.deleteMany({ where: { weeklyPackageId: { startsWith: 'refund-test-' } } });
  await db.payment.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'refund-test-' } } } });
  await db.paymentEvent.deleteMany({ where: { payment: { order: { weeklyPackageId: { startsWith: 'refund-test-' } } } } });
  await db.invoice.deleteMany({ where: { order: { weeklyPackageId: { startsWith: 'refund-test-' } } } });
  await db.packageItem.deleteMany({});
  await db.packageDay.deleteMany({});
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'refund-test-' } } });
  await db.auditLog.deleteMany({});
  await db.statusLog.deleteMany({});
}

describe('Refund (M6)', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';
    process.env.PAYMENT_PROVIDER = 'mock';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([USER_EMAIL, ADMIN_EMAIL]);

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({ data: { email: USER_EMAIL, passwordHash, role: 'USER' } });
    await db.user.create({ data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' } });

    const resUser = await login(USER_EMAIL, TEST_PASSWORD);
    expect(resUser.status).toBe(200);
    testState.userAAccessToken = (resUser.body as { accessToken: string }).accessToken;

    const resAdmin = await login(ADMIN_EMAIL, TEST_PASSWORD);
    expect(resAdmin.status).toBe(200);
    testState.adminAccessToken = (resAdmin.body as { accessToken: string }).accessToken;

    const now = Date.now();
    const weekStart = new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString();
    const weekEnd = new Date(now + 9 * 24 * 60 * 60 * 1000).toISOString();

    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'refund-test-package-001',
        name: 'refund-test-paket',
        price: 100000,
        isPublished: true,
        weekStart: new Date(weekStart),
        weekEnd: new Date(weekEnd),
        deliveryDays: 7,
        packageDays: {
          create: [
            {
              dayOfWeek: 1,
              menuName: 'Menu Senin',
              packageItems: { create: [{ menuItemName: 'Nasi', itemPrice: 50000 }] },
            },
            {
              dayOfWeek: 2,
              menuName: 'Menu Selasa',
              packageItems: { create: [{ menuItemName: 'Nasi', itemPrice: 50000 }] },
            },
          ],
        },
      },
    });
    testState.packageId = pkg.id;
    const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
    if (!user) throw new Error('User tidak ditemukan');

    const order = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 100000,
        deliveryFee: 0,
        weekStart: new Date(weekStart),
        weekEnd: new Date(weekEnd),
        orderDays: {
          create: [
            { dayOfWeek: 1, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
            { dayOfWeek: 2, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
          ],
        },
      },
      include: { orderDays: true },
    });
    testState.orderId = order.id;
    testState.dayId1 = order.orderDays[0].id;
    testState.dayId2 = order.orderDays[1].id;

    await db.payment.create({
      data: {
        orderId: order.id,
        method: 'QRIS',
        status: 'PAID',
        amount: 100000,
        providerRef: 'refund-test-provider-ref',
        paidAt: new Date(),
      },
    });
  });
  describe('POST /orders/:id/days/:dayId/cancel (USER)', () => {
    it('201 ajukan pembatalan hari 1 → REFUND REQUESTED, OrderDay CANCEL_PENDING', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderId}/days/${testState.dayId1}/cancel`,
        { reason: 'Dirubah rencana' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(201);
      const body = res.body as { id: string; status: string; amount: number; rfdNo: string | null };
      expect(body.status).toBe('REQUESTED');
      expect(body.amount).toBe(50000);
      expect(body.rfdNo).toBeNull();
      testState.refundId = body.id;

      const orderDay = await db.orderDay.findUnique({ where: { id: testState.dayId1 } });
      expect(orderDay!.status).toBe('CANCEL_PENDING');
      const refund = await db.refund.findUnique({ where: { id: body.id } });
      expect(refund!.status).toBe('REQUESTED');
      expect(refund!.idempotencyKey).toBeTruthy();
    });

    it('409 hari yang sama tidak bisa dire refund dua kali', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderId}/days/${testState.dayId1}/cancel`,
        { reason: 'Lagi' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');
    });

    it('201 nominal refund = dayPrice + deliveryFee sesi itu', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Paket test belum dibuat');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: packageId,
          status: 'PAID',
          // 70000 harga sesi + 9000 ongkir.
          totalAmount: 79000,
          deliveryFee: 9000,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [{ dayOfWeek: 3, status: 'SCHEDULED', dayPrice: 70000, deliveryFee: 9000 }],
          },
        },
        include: { orderDays: true },
      });
      const dayId = order.orderDays[0].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 79000,
          providerRef: 'refund-test-provider-ref-ongkir',
          paidAt: new Date(),
        },
      });

      const res = await postAuth(
        `/api/v1/orders/${order.id}/days/${dayId}/cancel`,
        { reason: 'Ongkir ikut dikembalikan' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(201);
      const body = res.body as { status: string; amount: number };
      expect(body.status).toBe('REQUESTED');
      expect(body.amount).toBe(79000);

      const refund = await db.refund.findFirst({ where: { orderDayId: dayId } });
      if (!refund) throw new Error('Refund tidak ditemukan');
      expect(refund.amount).toBe(79000);

      const item = await db.refundItem.findFirst({ where: { refundId: refund.id } });
      if (!item) throw new Error('RefundItem tidak ditemukan');
      expect(item.dayAmount).toBe(79000);
    });

    it('201 refund sesi 2 box = (dayPrice x 2) + deliveryFee', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Paket test belum dibuat');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: packageId,
          status: 'PAID',
          // (50000 x 2 box) + 9000 ongkir = 109000.
          totalAmount: 109000,
          deliveryFee: 9000,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [
              {
                dayOfWeek: 4,
                mealSlot: 'LUNCH',
                quantity: 2,
                status: 'SCHEDULED',
                dayPrice: 50000,
                deliveryFee: 9000,
              },
            ],
          },
        },
        include: { orderDays: true },
      });
      const dayId = order.orderDays[0].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 109000,
          providerRef: 'refund-test-provider-ref-box',
          paidAt: new Date(),
        },
      });

      const res = await postAuth(
        `/api/v1/orders/${order.id}/days/${dayId}/cancel`,
        { reason: 'Dua box sekaligus dibatalkan' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(201);
      const body = res.body as { status: string; amount: number };
      expect(body.status).toBe('REQUESTED');
      expect(body.amount).toBe(109000);

      const refund = await db.refund.findFirst({ where: { orderDayId: dayId } });
      if (!refund) throw new Error('Refund tidak ditemukan');
      const item = await db.refundItem.findFirst({ where: { refundId: refund.id } });
      if (!item) throw new Error('RefundItem tidak ditemukan');
      expect(item.dayAmount).toBe(109000);
    });

    it('404 order tidak ditemukan / bukan milik user', async () => {
      const res = await postAuth(
        '/api/v1/orders/non-existent-id/days/dummy-day/cancel',
        { reason: 'x' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(404);
    });

    it('401 tanpa token', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderId}/days/${testState.dayId2}/cancel`,
        { reason: 'x' },
      );
      expect(res.status).toBe(401);
    });

    it('403 USER tidak bisa mengakses endpoint admin refund', async () => {
      const res = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: 'dummy', action: 'APPROVE' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(403);
      expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    });
  });

  describe('PATCH /admin/refunds (ADMIN)', () => {
    it('200 ADMIN APPROVE refund → refund APPROVED, OrderDay CANCELLED', async () => {
      const res = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: testState.refundId, action: 'APPROVE', adminNote: 'Disetujui' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(200);
      const body = res.body as { id: string; status: string; action: string };
      expect(body.status).toBe('APPROVED');
      expect(body.action).toBe('APPROVE');

      const orderDay = await db.orderDay.findUnique({ where: { id: testState.dayId1 } });
      expect(orderDay!.status).toBe('CANCELLED');

      const refund = await db.refund.findUnique({ where: { id: testState.refundId } });
      expect(refund!.status).toBe('APPROVED');
      expect(refund!.adminId).toBeTruthy();
    });

    it('409 APPROVE refund yang sudah APPROVED', async () => {
      const res = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: testState.refundId, action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(409);
    });

    it('404 refund tidak ditemukan', async () => {
      const res = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: 'non-existent-refund-id', action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(404);
    });
  });
  describe('GET /admin/refunds (ADMIN)', () => {
    it('200 daftar semua refund', async () => {
      const res = await getAuth('/api/v1/admin/refunds', testState.adminAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as Array<{ id: string; status: string; rfdNo: string | null }>;
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
    });
  });

  describe('PROCESS manual (ADMIN) + batasan dana', () => {
    it('200 PROCESS refund APPROVED → REFUNDED, rfdNo cocok RFD/YYYY/MM/NNNNNN', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: testState.packageId!,
          status: 'PAID',
          totalAmount: 100000,
          deliveryFee: 0,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [
              { dayOfWeek: 3, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
              { dayOfWeek: 4, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
            ],
          },
        },
        include: { orderDays: true },
      });
      const dayId3 = order.orderDays[0].id;
      const dayId4 = order.orderDays[1].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 100000,
          providerRef: 'refund-test-provider-ref-2',
          paidAt: new Date(),
        },
      });

      const cancelRes = await postAuth(
        `/api/v1/orders/${order.id}/days/${dayId3}/cancel`,
        { reason: 'Manual refund' },
        testState.userAAccessToken,
      );
      expect(cancelRes.status).toBe(201);
      const refundId3 = (cancelRes.body as { id: string }).id;

      const approveRes = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: refundId3, action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(approveRes.status).toBe(200);

      const processRes = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: refundId3, action: 'PROCESS', referenceNumber: 'MANUAL-REF-001' },
        testState.adminAccessToken,
      );
      expect(processRes.status).toBe(200);
      const body = processRes.body as { status: string; rfdNo: string | null; paymentStatus: string };
      expect(body.status).toBe('REFUNDED');
      expect(body.rfdNo).toMatch(/^RFD\/\d{4}\/\d{2}\/\d{6}$/);
      expect(['PARTIALLY_REFUNDED', 'REFUNDED']).toContain(body.paymentStatus);

      const refund = await db.refund.findUnique({ where: { id: refundId3 } });
      expect(refund!.gatewayRef).toBe('MANUAL-REF-001');
      expect(refund!.processedAt).not.toBeNull();
      expect(refund!.rfdNo).toBe(body.rfdNo);

      const od3 = await db.orderDay.findUnique({ where: { id: dayId3 } });
      expect(od3!.status).toBe('CANCELLED');

      const od4 = await db.orderDay.findUnique({ where: { id: dayId4 } });
      expect(od4!.status).toBe('SCHEDULED');
    });
    it('400 PROCESS tanpa referenceNumber', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL } });
      if (!admin) throw new Error('Admin tidak ditemukan');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: testState.packageId!,
          status: 'PAID',
          totalAmount: 50000,
          deliveryFee: 0,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [{ dayOfWeek: 5, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 }],
          },
        },
        include: { orderDays: true },
      });
      const dayId5 = order.orderDays[0].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 50000,
          providerRef: 'refund-test-provider-ref-3',
          paidAt: new Date(),
        },
      });

      const refund = await db.refund.create({
        data: {
          orderDayId: dayId5,
          userId: user.id,
          status: 'APPROVED',
          amount: 50000,
          idempotencyKey: 'refund-test-approve-only',
          adminId: admin.id,
        },
      });

      const res = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: refund.id, action: 'PROCESS' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
    });

    it('409 total refund melebihi dana dibayar (row lock)', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: testState.packageId!,
          status: 'PAID',
          totalAmount: 50000,
          deliveryFee: 0,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [
              { dayOfWeek: 6, status: 'SCHEDULED', dayPrice: 30000, deliveryFee: 0 },
              { dayOfWeek: 7, status: 'SCHEDULED', dayPrice: 30000, deliveryFee: 0 },
            ],
          },
        },
        include: { orderDays: true },
      });
      const dayId6 = order.orderDays[0].id;
      const dayId7 = order.orderDays[1].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 50000,
          providerRef: 'refund-test-provider-ref-4',
          paidAt: new Date(),
        },
      });

      const r1 = await db.refund.create({
        data: {
          orderDayId: dayId6,
          userId: user.id,
          status: 'REQUESTED',
          amount: 30000,
          idempotencyKey: 'refund-test-concurrent-1',
        },
      });
      const r2 = await db.refund.create({
        data: {
          orderDayId: dayId7,
          userId: user.id,
          status: 'REQUESTED',
          amount: 30000,
          idempotencyKey: 'refund-test-concurrent-2',
        },
      });

      const res1 = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: r1.id, action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(res1.status).toBe(200);

      const res2 = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: r2.id, action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(res2.status).toBe(409);
      expect((res2.body as { error: { code: string } }).error.code).toBe('CONFLICT');
    });
    it('200 dua approve konkuren tidak melebihi dana (total tepat = paid)', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');

      const now = Date.now();
      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: testState.packageId!,
          status: 'PAID',
          totalAmount: 100000,
          deliveryFee: 0,
          weekStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [
              { dayOfWeek: 6, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
              { dayOfWeek: 7, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 },
            ],
          },
        },
        include: { orderDays: true },
      });
      const dayIdA = order.orderDays[0].id;
      const dayIdB = order.orderDays[1].id;

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 100000,
          providerRef: 'refund-test-provider-ref-5',
          paidAt: new Date(),
        },
      });

      const rA = await db.refund.create({
        data: {
          orderDayId: dayIdA,
          userId: user.id,
          status: 'REQUESTED',
          amount: 50000,
          idempotencyKey: 'refund-test-concurrent-a',
        },
      });
      const rB = await db.refund.create({
        data: {
          orderDayId: dayIdB,
          userId: user.id,
          status: 'REQUESTED',
          amount: 50000,
          idempotencyKey: 'refund-test-concurrent-b',
        },
      });

      const results = await Promise.all([
        patchAuth('/api/v1/admin/refunds', { refundId: rA.id, action: 'APPROVE' }, testState.adminAccessToken),
        patchAuth('/api/v1/admin/refunds', { refundId: rB.id, action: 'APPROVE' }, testState.adminAccessToken),
      ]);
      expect(results[0].status).toBe(200);
      expect(results[1].status).toBe(200);

      const odA = await db.orderDay.findUnique({ where: { id: dayIdA } });
      const odB = await db.orderDay.findUnique({ where: { id: dayIdB } });
      expect(odA!.status).toBe('CANCELLED');
      expect(odB!.status).toBe('CANCELLED');
    });
  });

  describe('Batas waktu pembatalan per sesi (R-01)', () => {
    it('mengizinkan 1 menit sebelum batas, menolak tepat di batas & sesudah batas, dan DINNER tetap boleh saat LUNCH sudah lewat', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Package tidak ditemukan');

      // weekStart lintas tengah malam UTC: 2026-12-06T17:00:00Z = Senin 2026-12-07 WIB.
      // dayOfWeek = 3 (Rabu) = 2026-12-09 WIB.
      // LUNCH chefStart 08:00 WIB -> batas 12 jam sebelum = 2026-12-08 20:00 WIB.
      // DINNER chefStart 13:00 WIB -> batas 12 jam sebelum = 2026-12-09 01:00 WIB.
      const createPaidOrder = async (suffix: string, mealSlot: 'LUNCH' | 'DINNER') => {
        const order = await db.order.create({
          data: {
            userId: user.id,
            weeklyPackageId: packageId,
            status: 'PAID',
            totalAmount: 50000,
            deliveryFee: 0,
            weekStart: new Date('2026-12-06T17:00:00.000Z'),
            weekEnd: new Date('2026-12-13T16:59:59.000Z'),
            orderDays: {
              create: [{ dayOfWeek: 3, mealSlot, status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 }],
            },
          },
          include: { orderDays: true },
        });
        await db.payment.create({
          data: {
            orderId: order.id,
            method: 'QRIS',
            status: 'PAID',
            amount: 50000,
            providerRef: `refund-deadline-ref-${suffix}`,
            paidAt: new Date(),
          },
        });
        return { orderId: order.id, dayId: order.orderDays[0].id };
      };

      const oBefore = await createPaidOrder('before', 'LUNCH');
      const oExact = await createPaidOrder('exact', 'LUNCH');
      const oAfter = await createPaidOrder('after', 'LUNCH');
      const oDinner = await createPaidOrder('dinner', 'DINNER');

      try {
        vi.useFakeTimers({ toFake: ['Date'] });

        // 1) 1 menit sebelum batas LUNCH (19:59 WIB) -> 201
        vi.setSystemTime(new Date('2026-12-08T19:59:00+07:00'));
        const tokenBefore = ((await login(USER_EMAIL, TEST_PASSWORD)).body as { accessToken: string }).accessToken;
        const resBefore = await postAuth(
          `/api/v1/orders/${oBefore.orderId}/days/${oBefore.dayId}/cancel`,
          { reason: '1 menit sebelum batas' },
          tokenBefore,
        );
        expect(resBefore.status).toBe(201);

        // 2) Tepat di batas LUNCH (20:00 WIB) -> 409
        vi.setSystemTime(new Date('2026-12-08T20:00:00+07:00'));
        const tokenExact = ((await login(USER_EMAIL, TEST_PASSWORD)).body as { accessToken: string }).accessToken;
        const resExact = await postAuth(
          `/api/v1/orders/${oExact.orderId}/days/${oExact.dayId}/cancel`,
          { reason: 'Tepat di batas' },
          tokenExact,
        );
        expect(resExact.status).toBe(409);

        // 3) Sesudah batas LUNCH (20:01 WIB) -> 409
        vi.setSystemTime(new Date('2026-12-08T20:01:00+07:00'));
        const tokenAfter = ((await login(USER_EMAIL, TEST_PASSWORD)).body as { accessToken: string }).accessToken;
        const resAfter = await postAuth(
          `/api/v1/orders/${oAfter.orderId}/days/${oAfter.dayId}/cancel`,
          { reason: 'Sesudah batas' },
          tokenAfter,
        );
        expect(resAfter.status).toBe(409);

        // 4) Saat batas LUNCH sudah lewat (21:00 WIB), DINNER hari yang sama masih boleh -> 201
        vi.setSystemTime(new Date('2026-12-08T21:00:00+07:00'));
        const tokenDinner = ((await login(USER_EMAIL, TEST_PASSWORD)).body as { accessToken: string }).accessToken;
        const resDinner = await postAuth(
          `/api/v1/orders/${oDinner.orderId}/days/${oDinner.dayId}/cancel`,
          { reason: 'Batalkan sesi DINNER' },
          tokenDinner,
        );
        expect(resDinner.status).toBe(201);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('Pembatalan hanya untuk SCHEDULED', () => {
    it('409 pengajuan pada hari IN_PRODUCTION ditolak, status tetap dan tanpa refund', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Package tidak ditemukan');

      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: packageId,
          status: 'PAID',
          totalAmount: 50000,
          deliveryFee: 0,
          weekStart: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(Date.now() + 37 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [{ dayOfWeek: 5, status: 'IN_PRODUCTION', dayPrice: 50000, deliveryFee: 0 }],
          },
        },
        include: { orderDays: true },
      });
      const dayId = order.orderDays[0].id;
      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 50000,
          providerRef: 'refund-test-provider-ref-in-production',
          paidAt: new Date(),
        },
      });

      const res = await postAuth(
        `/api/v1/orders/${order.id}/days/${dayId}/cancel`,
        { reason: 'Sudah dimasak' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(409);
      expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');

      const od = await db.orderDay.findUnique({ where: { id: dayId } });
      expect(od?.status).toBe('IN_PRODUCTION');
      const refundCount = await db.refund.count({ where: { orderDayId: dayId } });
      expect(refundCount).toBe(0);
    });
  });

  describe('Regresi QA: PARTIALLY_REFUNDED, batas total refund (row lock), Zod & TOCTOU', () => {
    it('mengizinkan refund sesi berikutnya pada PARTIALLY_REFUNDED dan menjaga total refund <= pembayaran pada pengajuan paralel', async () => {
      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Package tidak ditemukan');

      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: packageId,
          status: 'PAID',
          totalAmount: 80000,
          deliveryFee: 0,
          weekStart: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(Date.now() + 37 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [
              { dayOfWeek: 1, mealSlot: 'LUNCH', status: 'SCHEDULED', dayPrice: 40000, deliveryFee: 0 },
              { dayOfWeek: 2, mealSlot: 'LUNCH', status: 'SCHEDULED', dayPrice: 40000, deliveryFee: 0 },
              { dayOfWeek: 3, mealSlot: 'LUNCH', status: 'SCHEDULED', dayPrice: 40000, deliveryFee: 0 },
            ],
          },
        },
        include: { orderDays: { orderBy: { dayOfWeek: 'asc' } } },
      });
      const d1 = order.orderDays[0];
      const d2 = order.orderDays[1];
      const d3 = order.orderDays[2];
      if (!d1 || !d2 || !d3) throw new Error('OrderDays tidak lengkap');

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 80000,
          providerRef: `refund-reg-partial-${order.id}`,
          paidAt: new Date(),
        },
      });

      // 1) Refund sesi 1 sampai REFUNDED -> payment menjadi PARTIALLY_REFUNDED (sisa dana 40.000)
      const c1 = await postAuth(
        `/api/v1/orders/${order.id}/days/${d1.id}/cancel`,
        { reason: 'Sesi 1 batal' },
        testState.userAAccessToken,
      );
      expect(c1.status).toBe(201);
      const { id: r1Id } = z.object({ id: z.string() }).parse(c1.body);

      const app1 = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: r1Id, action: 'APPROVE' },
        testState.adminAccessToken,
      );
      expect(app1.status).toBe(200);

      const proc1 = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: r1Id, action: 'PROCESS', referenceNumber: 'REF-REG-001' },
        testState.adminAccessToken,
      );
      expect(proc1.status).toBe(200);
      expect(z.object({ paymentStatus: z.string() }).parse(proc1.body).paymentStatus).toBe(
        'PARTIALLY_REFUNDED',
      );

      // 2) Dua pengajuan paralel pada PARTIALLY_REFUNDED (masing-masing 40.000, sisa dana hanya 40.000)
      const [c2, c3] = await Promise.all([
        postAuth(
          `/api/v1/orders/${order.id}/days/${d2.id}/cancel`,
          { reason: 'Sesi 2 batal paralel' },
          testState.userAAccessToken,
        ),
        postAuth(
          `/api/v1/orders/${order.id}/days/${d3.id}/cancel`,
          { reason: 'Sesi 3 batal paralel' },
          testState.userAAccessToken,
        ),
      ]);

      const statuses = [c2.status, c3.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const rejected = c2.status === 409 ? c2 : c3;
      expect(
        z.object({ error: z.object({ code: z.string() }) }).parse(rejected.body).error.code,
      ).toBe('CONFLICT');

      const activeRefunds = await db.refund.findMany({
        where: {
          orderDay: { orderId: order.id },
          status: { in: ['REQUESTED', 'APPROVED', 'PROCESSING', 'REFUNDED'] },
        },
      });
      const totalRefundAmount = activeRefunds.reduce((sum, item) => sum + item.amount, 0);
      expect(totalRefundAmount).toBe(80000);
    });

    it('menolak REJECT tanpa rejectionReason dan PROCESS tanpa referenceNumber dengan 400 sebelum lookup DB, serta mencegah TOCTOU APPROVE vs REJECT', async () => {
      const missingReason = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: 'non-existent-id', action: 'REJECT' },
        testState.adminAccessToken,
      );
      expect(missingReason.status).toBe(400);
      expect(
        z.object({ error: z.object({ code: z.string() }) }).parse(missingReason.body).error.code,
      ).toBe('VALIDATION_ERROR');

      const missingRef = await patchAuth(
        '/api/v1/admin/refunds',
        { refundId: 'non-existent-id', action: 'PROCESS' },
        testState.adminAccessToken,
      );
      expect(missingRef.status).toBe(400);
      expect(
        z.object({ error: z.object({ code: z.string() }) }).parse(missingRef.body).error.code,
      ).toBe('VALIDATION_ERROR');

      const user = await db.user.findUnique({ where: { email: USER_EMAIL } });
      if (!user) throw new Error('User tidak ditemukan');
      const packageId = testState.packageId;
      if (!packageId) throw new Error('Package tidak ditemukan');

      const order = await db.order.create({
        data: {
          userId: user.id,
          weeklyPackageId: packageId,
          status: 'PAID',
          totalAmount: 50000,
          deliveryFee: 0,
          weekStart: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(Date.now() + 37 * 24 * 60 * 60 * 1000),
          orderDays: {
            create: [{ dayOfWeek: 4, mealSlot: 'LUNCH', status: 'SCHEDULED', dayPrice: 50000, deliveryFee: 0 }],
          },
        },
        include: { orderDays: true },
      });
      const od = order.orderDays[0];
      if (!od) throw new Error('OrderDay tidak ditemukan');

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 50000,
          providerRef: `refund-reg-toctou-${order.id}`,
          paidAt: new Date(),
        },
      });

      const cancelRes = await postAuth(
        `/api/v1/orders/${order.id}/days/${od.id}/cancel`,
        { reason: 'Uji TOCTOU' },
        testState.userAAccessToken,
      );
      expect(cancelRes.status).toBe(201);
      const { id: refundId } = z.object({ id: z.string() }).parse(cancelRes.body);

      const [rApprove, rReject] = await Promise.all([
        patchAuth(
          '/api/v1/admin/refunds',
          { refundId, action: 'APPROVE' },
          testState.adminAccessToken,
        ),
        patchAuth(
          '/api/v1/admin/refunds',
          { refundId, action: 'REJECT', rejectionReason: 'Tolak paralel' },
          testState.adminAccessToken,
        ),
      ]);
      expect([rApprove.status, rReject.status].sort((a, b) => a - b)).toEqual([200, 409]);
    });
  });

  afterAll(async () => {
    await cleanupEmails([USER_EMAIL, ADMIN_EMAIL]);
    await db.$disconnect();
  });
});