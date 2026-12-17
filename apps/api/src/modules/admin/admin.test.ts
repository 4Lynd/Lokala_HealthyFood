import { PrismaClient } from '@lokala/db';
import {
  AdminAuditLogItemSchema,
  AdminOrderItemSchema,
  AdminOverviewResponseSchema,
  AdminUserItemSchema,
} from '@lokala/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { hashPassword } from '../../lib/auth';
import { InvoiceDetailResponseSchema } from '../payments/invoice.route';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const ADMIN_EMAIL = 'admin-ops-admin@example.com';
const USER_EMAIL = 'admin-ops-user@example.com';
const CHEF_EMAIL = 'admin-ops-chef@example.com';
const COURIER_EMAIL = 'admin-ops-courier@example.com';
const TEST_PASSWORD = 'TestPassword123A';

const MANAGED_EMAILS = [
  ADMIN_EMAIL,
  USER_EMAIL,
  CHEF_EMAIL,
  COURIER_EMAIL,
  'admin-ops-created-courier@example.com',
  'admin-ops-customer-solo@example.com',
];

async function cleanupTestArtifacts(): Promise<void> {
  await db.courierAssignment.deleteMany({
    where: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } },
  });
  await db.invoice.deleteMany({
    where: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } },
  });
  await db.payment.deleteMany({
    where: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } },
  });
  await db.refundItem.deleteMany({
    where: { refund: { orderDay: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } } } },
  });
  await db.refund.deleteMany({
    where: { orderDay: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } } },
  });
  await db.orderDay.deleteMany({
    where: { order: { weeklyPackageId: { startsWith: 'admin-ops-' } } },
  });
  await db.order.deleteMany({
    where: { weeklyPackageId: { startsWith: 'admin-ops-' } },
  });
  await db.weeklyPackage.deleteMany({
    where: { id: { startsWith: 'admin-ops-' } },
  });
  await db.address.deleteMany({
    where: { user: { email: { in: MANAGED_EMAILS } } },
  });
  await db.auditLog.deleteMany({
    where: { user: { email: { in: MANAGED_EMAILS } } },
  });
  await db.refreshToken.deleteMany({
    where: { user: { email: { in: MANAGED_EMAILS } } },
  });
  await db.user.deleteMany({
    where: { email: { in: MANAGED_EMAILS } },
  });
}

async function apiReq(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    }),
  );
  const contentType = res.headers.get('content-type') ?? '';
  const json = contentType.includes('application/json') ? await res.json() : null;
  return { status: res.status, json };
}

const LoginTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
});

async function loginAs(email: string, password: string): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await apiReq('POST', '/api/v1/login', {
    body: { email, password },
    headers: { 'x-rate-limit-key': `admin-ops-${email}-${Date.now()}-${Math.random()}` },
  });
  expect(res.status).toBe(200);
  return LoginTokensSchema.parse(res.json);
}

describe('Operational Admin Endpoints (A-03, A-04, A-09, A-10)', () => {
  let adminToken = '';
  let adminId = '';
  let userToken = '';
  let chefToken = '';
  let courierToken = '';
  let courierId = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;

    await cleanupTestArtifacts();

    const passwordHash = await hashPassword(TEST_PASSWORD);
    const createdAdmin = await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN', isActive: true },
    });
    adminId = createdAdmin.id;

    await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER', isActive: true },
    });
    await db.user.create({
      data: { email: CHEF_EMAIL, passwordHash, role: 'CHEF', isActive: true },
    });
    const createdCourier = await db.user.create({
      data: { email: COURIER_EMAIL, passwordHash, role: 'COURIER', isActive: true },
    });
    courierId = createdCourier.id;

    adminToken = (await loginAs(ADMIN_EMAIL, TEST_PASSWORD)).accessToken;
    userToken = (await loginAs(USER_EMAIL, TEST_PASSWORD)).accessToken;
    chefToken = (await loginAs(CHEF_EMAIL, TEST_PASSWORD)).accessToken;
    courierToken = (await loginAs(COURIER_EMAIL, TEST_PASSWORD)).accessToken;
  });

  afterAll(async () => {
    await cleanupTestArtifacts();
    await db.$disconnect();
  });

  describe('RBAC: penolakan 401 dan 403 di seluruh endpoint operasional admin', () => {
    const protectedTargets: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/v1/admin/overview' },
      { method: 'GET', path: '/api/v1/admin/orders' },
      { method: 'GET', path: '/api/v1/admin/users' },
      {
        method: 'POST',
        path: '/api/v1/admin/users',
        body: { email: 'x@example.com', password: 'Password123', role: 'COURIER' },
      },
      {
        method: 'PATCH',
        path: '/api/v1/admin/users/some-user-id',
        body: { isActive: false },
      },
      { method: 'GET', path: '/api/v1/admin/audit-logs' },
    ];

    it('menolak permintaan tanpa token dengan 401', async () => {
      for (const target of protectedTargets) {
        const res = await apiReq(target.method, target.path, { body: target.body });
        expect(res.status, `${target.method} ${target.path}`).toBe(401);
      }
    });

    it('menolak peran USER, CHEF, dan COURIER dengan 403', async () => {
      for (const token of [userToken, chefToken, courierToken]) {
        for (const target of protectedTargets) {
          const res = await apiReq(target.method, target.path, {
            token,
            body: target.body,
          });
          expect(res.status, `${target.method} ${target.path}`).toBe(403);
        }
      }
    });
  });

  describe('GET /admin/overview (A-09)', () => {
    it('menolak format tanggal tidak valid (400)', async () => {
      const res = await apiReq('GET', '/api/v1/admin/overview?date=10-12-2026', {
        token: adminToken,
      });
      expect(res.status).toBe(400);
    });

    it('menghitung metrik pesanan, box LUNCH/DINNER pada tanggal WIB, serta deteksi dapur Surakarta & tarif ongkir', async () => {
      const OVERVIEW_DATE = '2027-01-04'; // Senin 2027-01-04 WIB
      const depotBackup = await db.setting.findUnique({ where: { key: 'depot' } });
      const feeBackup = await db.setting.findUnique({ where: { key: 'delivery_fee_per_km' } });

      const customer = await db.user.create({
        data: {
          email: 'admin-ops-customer-solo@example.com',
          passwordHash: await hashPassword(TEST_PASSWORD),
          role: 'USER',
          isActive: true,
        },
      });

      const pkg = await db.weeklyPackage.create({
        data: {
          id: 'admin-ops-overview-pkg',
          name: 'Paket Uji Overview',
          price: 100000,
          isPublished: true,
          weekStart: new Date('2027-01-04T00:00:00Z'),
          weekEnd: new Date('2027-01-09T23:59:59Z'),
          deliveryDays: 6,
          packageDays: {
            create: [
              { dayOfWeek: 1, mealSlot: 'LUNCH', price: 45000, menuName: 'Senin Siang' },
              { dayOfWeek: 1, mealSlot: 'DINNER', price: 50000, menuName: 'Senin Malam' },
            ],
          },
        },
      });

      const paidOrder = await db.order.create({
        data: {
          userId: customer.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 196000,
          deliveryFee: 6000,
          weekStart: new Date('2027-01-04T00:00:00Z'),
          weekEnd: new Date('2027-01-09T23:59:59Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                quantity: 2,
                status: 'SCHEDULED',
                dayPrice: 45000,
                deliveryFee: 3000,
              },
              {
                dayOfWeek: 1,
                mealSlot: 'DINNER',
                quantity: 2,
                status: 'READY',
                dayPrice: 50000,
                deliveryFee: 3000,
              },
            ],
          },
        },
      });

      try {
        // 1) Set depot di Jakarta & tarif ongkir 0 -> depotInSurakarta: false, deliveryFeeNeedsAttention: true
        await db.setting.upsert({
          where: { key: 'depot' },
          create: {
            key: 'depot',
            value: {
              name: 'Dapur Lama Jakarta',
              address: 'Jl. Contoh Jakarta',
              latitude: -6.2088,
              longitude: 106.8456,
            },
          },
          update: {
            value: {
              name: 'Dapur Lama Jakarta',
              address: 'Jl. Contoh Jakarta',
              latitude: -6.2088,
              longitude: 106.8456,
            },
          },
        });
        await db.setting.upsert({
          where: { key: 'delivery_fee_per_km' },
          create: { key: 'delivery_fee_per_km', value: 0 },
          update: { value: 0 },
        });

        const jktRes = await apiReq('GET', `/api/v1/admin/overview?date=${OVERVIEW_DATE}`, {
          token: adminToken,
        });
        expect(jktRes.status).toBe(200);
        const jktParsed = AdminOverviewResponseSchema.safeParse(jktRes.json);
        expect(jktParsed.success).toBe(true);
        if (jktParsed.success) {
          expect(jktParsed.data.readiness.depotConfigured).toBe(true);
          expect(jktParsed.data.readiness.depotInSurakarta).toBe(false);
          expect(jktParsed.data.readiness.deliveryFeeNeedsAttention).toBe(true);
          expect(jktParsed.data.todayBoxes.lunchBoxes).toBeGreaterThanOrEqual(2);
          expect(jktParsed.data.todayBoxes.dinnerBoxes).toBeGreaterThanOrEqual(2);
          expect(jktParsed.data.financials.grossPaidRevenue).toBeGreaterThanOrEqual(196000);
        }

        // 2) Pindah depot ke Surakarta & tarif ongkir 3000 -> keduanya siap
        await db.setting.update({
          where: { key: 'depot' },
          data: {
            value: {
              name: 'Dapur Lokala Surakarta',
              address: 'Jl. Slamet Riyadi No. 200, Surakarta',
              latitude: -7.5666,
              longitude: 110.8282,
            },
          },
        });
        await db.setting.update({
          where: { key: 'delivery_fee_per_km' },
          data: { value: 3000 },
        });

        const soloRes = await apiReq('GET', `/api/v1/admin/overview?date=${OVERVIEW_DATE}`, {
          token: adminToken,
        });
        expect(soloRes.status).toBe(200);
        const soloParsed = AdminOverviewResponseSchema.safeParse(soloRes.json);
        expect(soloParsed.success).toBe(true);
        if (soloParsed.success) {
          expect(soloParsed.data.readiness.depotInSurakarta).toBe(true);
          expect(soloParsed.data.readiness.deliveryFeeNeedsAttention).toBe(false);
        }
      } finally {
        await db.order.deleteMany({ where: { id: paidOrder.id } });
        await db.weeklyPackage.deleteMany({ where: { id: pkg.id } });
        await db.user.deleteMany({ where: { id: customer.id } });
        if (depotBackup && depotBackup.value !== null && typeof depotBackup.value === 'object') {
          await db.setting.upsert({
            where: { key: 'depot' },
            create: { key: 'depot', value: depotBackup.value },
            update: { value: depotBackup.value },
          });
        }
        if (feeBackup && typeof feeBackup.value === 'number') {
          await db.setting.upsert({
            where: { key: 'delivery_fee_per_km' },
            create: { key: 'delivery_fee_per_km', value: feeBackup.value },
            update: { value: feeBackup.value },
          });
        }
      }
    });
  });

  describe('GET /admin/orders & GET /orders/:id/invoice oleh ADMIN (A-04, PRD §11)', () => {
    it('mengembalikan pesanan dengan distanceKm dari dapur, filter status/weekStart/courierId, dan akses signed URL nota', async () => {
      const depotBackup = await db.setting.findUnique({ where: { key: 'depot' } });
      await db.setting.upsert({
        where: { key: 'depot' },
        create: {
          key: 'depot',
          value: {
            name: 'Dapur Solo',
            address: 'Jl. Slamet Riyadi, Surakarta',
            latitude: -7.5666,
            longitude: 110.8282,
          },
        },
        update: {
          value: {
            name: 'Dapur Solo',
            address: 'Jl. Slamet Riyadi, Surakarta',
            latitude: -7.5666,
            longitude: 110.8282,
          },
        },
      });

      const customer = await db.user.create({
        data: {
          email: 'admin-ops-customer-solo@example.com',
          passwordHash: await hashPassword(TEST_PASSWORD),
          role: 'USER',
          isActive: true,
        },
      });

      const address = await db.address.create({
        data: {
          userId: customer.id,
          label: 'Rumah Jebres',
          street: 'Jl. Ir. Sutami No. 36',
          city: 'Surakarta',
          postalCode: '57126',
          note: 'Sebelah kampus UNS',
          latitude: -7.5589,
          longitude: 110.8562,
          isDefault: true,
        },
      });

      const pkg = await db.weeklyPackage.create({
        data: {
          id: 'admin-ops-orders-pkg',
          name: 'Paket Uji Admin Orders',
          price: 90000,
          isPublished: true,
          weekStart: new Date('2027-01-11T00:00:00Z'),
          weekEnd: new Date('2027-01-16T23:59:59Z'),
          deliveryDays: 6,
          packageDays: {
            create: [{ dayOfWeek: 1, mealSlot: 'LUNCH', price: 45000, menuName: 'Senin Siang' }],
          },
        },
      });

      const order = await db.order.create({
        data: {
          userId: customer.id,
          weeklyPackageId: pkg.id,
          status: 'PAID',
          totalAmount: 90000,
          deliveryFee: 0,
          weekStart: new Date('2027-01-11T00:00:00Z'),
          weekEnd: new Date('2027-01-16T23:59:59Z'),
          orderDays: {
            create: [
              {
                dayOfWeek: 1,
                mealSlot: 'LUNCH',
                quantity: 2,
                status: 'SCHEDULED',
                dayPrice: 45000,
                deliveryFee: 0,
                note: 'Tanpa sambal',
              },
            ],
          },
        },
        include: { orderDays: true },
      });
      const firstDayId = order.orderDays[0]?.id ?? '';

      await db.payment.create({
        data: {
          orderId: order.id,
          method: 'QRIS',
          status: 'PAID',
          amount: 90000,
          providerRef: `admin-ops-pay-${Date.now()}`,
          paidAt: new Date(),
        },
      });

      const invoiceNo = `INV/2027/01/ADM-${Date.now()}`;
      await db.invoice.create({
        data: {
          orderId: order.id,
          invoiceNo,
          amount: 90000,
        },
      });

      await db.courierAssignment.create({
        data: {
          orderId: order.id,
          orderDayId: firstDayId,
          courierId,
          assignedBy: adminId,
          isManual: true,
        },
      });

      try {
        const res = await apiReq(
          'GET',
          `/api/v1/admin/orders?status=PAID&weekStart=2027-01-11&courierId=${courierId}&search=customer-solo`,
          { token: adminToken },
        );
        expect(res.status).toBe(200);
        const parsed = z.array(AdminOrderItemSchema).safeParse(res.json);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
          const found = parsed.data.find((o) => o.id === order.id);
          expect(found).toBeDefined();
          expect(found?.customerEmail).toBe('admin-ops-customer-solo@example.com');
          expect(found?.customerAddress?.distanceKm).toBeGreaterThan(0);
          expect(found?.invoice?.invoiceNo).toBe(invoiceNo);
          expect(found?.orderDays[0]?.courierEmail).toBe(COURIER_EMAIL);
        }

        // Admin juga dapat mengambil signed URL nota pesanan pelanggan
        const invRes = await apiReq('GET', `/api/v1/orders/${order.id}/invoice`, {
          token: adminToken,
        });
        expect(invRes.status).toBe(200);
        const parsedInv = InvoiceDetailResponseSchema.safeParse(invRes.json);
        expect(parsedInv.success).toBe(true);
      } finally {
        await db.courierAssignment.deleteMany({ where: { orderId: order.id } });
        await db.invoice.deleteMany({ where: { orderId: order.id } });
        await db.payment.deleteMany({ where: { orderId: order.id } });
        await db.order.deleteMany({ where: { id: order.id } });
        await db.weeklyPackage.deleteMany({ where: { id: pkg.id } });
        await db.address.deleteMany({ where: { id: address.id } });
        await db.user.deleteMany({ where: { id: customer.id } });
        if (depotBackup && depotBackup.value !== null && typeof depotBackup.value === 'object') {
          await db.setting.upsert({
            where: { key: 'depot' },
            create: { key: 'depot', value: depotBackup.value },
            update: { value: depotBackup.value },
          });
        }
      }
    });
  });

  describe('Kelola Akun Semua Peran & Audit Log (A-03, A-10)', () => {
    let createdCourierId = '';

    it('POST /admin/users membuat akun baru tanpa membocorkan passwordHash, dan menolak duplikat email (409)', async () => {
      const createRes = await apiReq('POST', '/api/v1/admin/users', {
        token: adminToken,
        body: {
          email: 'admin-ops-created-courier@example.com',
          password: 'CourierPassword123',
          role: 'COURIER',
        },
      });
      expect(createRes.status).toBe(201);
      expect(JSON.stringify(createRes.json)).not.toContain('passwordHash');
      const parsed = AdminUserItemSchema.safeParse(createRes.json);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        createdCourierId = parsed.data.id;
        expect(parsed.data.role).toBe('COURIER');
        expect(parsed.data.isActive).toBe(true);
      }

      const dupRes = await apiReq('POST', '/api/v1/admin/users', {
        token: adminToken,
        body: {
          email: 'admin-ops-created-courier@example.com',
          password: 'CourierPassword123',
          role: 'COURIER',
        },
      });
      expect(dupRes.status).toBe(409);
    });

    it('GET /admin/users memfilter akun berdasarkan role & isActive tanpa passwordHash', async () => {
      const res = await apiReq('GET', '/api/v1/admin/users?role=COURIER&isActive=true', {
        token: adminToken,
      });
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.json)).not.toContain('passwordHash');
      const parsed = z.array(AdminUserItemSchema).safeParse(res.json);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.every((u) => u.role === 'COURIER' && u.isActive)).toBe(true);
        expect(parsed.data.some((u) => u.id === createdCourierId)).toBe(true);
      }
    });

    it('PATCH /admin/users/:id menolak self-deactivate & self-demote (409), menolak ID tak ada (404), dan input kosong (400)', async () => {
      const selfDisable = await apiReq('PATCH', `/api/v1/admin/users/${adminId}`, {
        token: adminToken,
        body: { isActive: false },
      });
      expect(selfDisable.status).toBe(409);

      const selfDemote = await apiReq('PATCH', `/api/v1/admin/users/${adminId}`, {
        token: adminToken,
        body: { role: 'USER' },
      });
      expect(selfDemote.status).toBe(409);

      const notFound = await apiReq('PATCH', '/api/v1/admin/users/tidak-ada-id-999', {
        token: adminToken,
        body: { isActive: false },
      });
      expect(notFound.status).toBe(404);

      const emptyPatch = await apiReq('PATCH', `/api/v1/admin/users/${createdCourierId}`, {
        token: adminToken,
        body: {},
      });
      expect(emptyPatch.status).toBe(400);
    });

    it('PATCH /admin/users/:id reset password & nonaktifkan akun mencabut seluruh refresh token aktif serta tercatat di audit-logs', async () => {
      // Login akun kurir baru -> dapat refreshToken1
      const tokens1 = await loginAs('admin-ops-created-courier@example.com', 'CourierPassword123');

      // Reset password oleh admin -> refreshToken1 harus dicabut
      const resetRes = await apiReq('PATCH', `/api/v1/admin/users/${createdCourierId}`, {
        token: adminToken,
        body: { newPassword: 'NewCourierPassword456' },
      });
      expect(resetRes.status).toBe(200);

      const refreshAfterReset = await apiReq('POST', '/api/v1/refresh', {
        body: { refreshToken: tokens1.refreshToken },
      });
      expect(refreshAfterReset.status).toBe(401);

      // Login dengan password baru berhasil -> dapat refreshToken2 & accessToken2
      const tokens2 = await loginAs(
        'admin-ops-created-courier@example.com',
        'NewCourierPassword456',
      );

      // Nonaktifkan akun oleh admin -> baik accessToken2 maupun refreshToken2 harus ditolak 401
      const disableRes = await apiReq('PATCH', `/api/v1/admin/users/${createdCourierId}`, {
        token: adminToken,
        body: { isActive: false },
      });
      expect(disableRes.status).toBe(200);

      const meDisabled = await apiReq('GET', '/api/v1/me', { token: tokens2.accessToken });
      expect(meDisabled.status).toBe(401);

      const refreshDisabled = await apiReq('POST', '/api/v1/refresh', {
        body: { refreshToken: tokens2.refreshToken },
      });
      expect(refreshDisabled.status).toBe(401);

      // Periksa GET /admin/audit-logs?entityType=User&limit=20
      const auditRes = await apiReq('GET', '/api/v1/admin/audit-logs?entityType=User&limit=20', {
        token: adminToken,
      });
      expect(auditRes.status).toBe(200);
      const rawAuditText = JSON.stringify(auditRes.json);
      expect(rawAuditText).not.toContain('NewCourierPassword456');
      expect(rawAuditText).not.toContain('CourierPassword123');
      expect(rawAuditText).not.toContain('passwordHash');

      const parsedAudit = z.array(AdminAuditLogItemSchema).safeParse(auditRes.json);
      expect(parsedAudit.success).toBe(true);
      if (parsedAudit.success) {
        const actions = parsedAudit.data
          .filter((item) => item.entityId === createdCourierId)
          .map((item) => item.action);
        expect(actions).toContain('USER_CREATE');
        expect(actions).toContain('USER_RESET_PASSWORD');
        expect(actions).toContain('USER_UPDATE');
      }
    });
  });

  describe('Filter statusGroup & DELETE /admin/orders/:id (pesanan dibatalkan/kedaluwarsa)', () => {
    it('GET /admin/orders?statusGroup=NEW|APPROVED|CANCELLED memfilter sesuai grup & DELETE /admin/orders/:id hanya menghapus CANCELLED/EXPIRED', async () => {
      const passwordHash = await hashPassword(TEST_PASSWORD);
      const customer = await db.user.create({
        data: {
          email: 'admin-ops-delete-order@example.com',
          passwordHash,
          role: 'USER',
        },
      });
      const weekStart = new Date('2027-02-01T00:00:00.000Z');
      const weekEnd = new Date('2027-02-06T23:59:59.000Z');

      const pkg = await db.weeklyPackage.create({
        data: {
          name: 'Paket Uji Delete Order',
          price: 100_000,
          weekStart,
          weekEnd,
          isPublished: true,
        },
      });

      const [pendingOrd, paidOrd, cancelledOrd, expiredOrd] = await Promise.all([
        db.order.create({
          data: {
            userId: customer.id,
            weeklyPackageId: pkg.id,
            status: 'PENDING_PAYMENT',
            totalAmount: 100_000,
            deliveryFee: 0,
            weekStart,
            weekEnd,
          },
        }),
        db.order.create({
          data: {
            userId: customer.id,
            weeklyPackageId: pkg.id,
            status: 'PAID',
            totalAmount: 100_000,
            deliveryFee: 0,
            weekStart,
            weekEnd,
          },
        }),
        db.order.create({
          data: {
            userId: customer.id,
            weeklyPackageId: pkg.id,
            status: 'CANCELLED',
            totalAmount: 100_000,
            deliveryFee: 0,
            weekStart,
            weekEnd,
          },
        }),
        db.order.create({
          data: {
            userId: customer.id,
            weeklyPackageId: pkg.id,
            status: 'EXPIRED',
            totalAmount: 100_000,
            deliveryFee: 0,
            weekStart,
            weekEnd,
          },
        }),
      ]);

      try {
        // Filter statusGroup
        const newGroupRes = await apiReq(
          'GET',
          '/api/v1/admin/orders?statusGroup=NEW&search=admin-ops-delete-order',
          { token: adminToken },
        );
        expect(newGroupRes.status).toBe(200);
        const newIds = (newGroupRes.json as Array<{ id: string }>).map((o) => o.id);
        expect(newIds).toEqual([pendingOrd.id]);

        const approvedGroupRes = await apiReq(
          'GET',
          '/api/v1/admin/orders?statusGroup=APPROVED&search=admin-ops-delete-order',
          { token: adminToken },
        );
        expect(approvedGroupRes.status).toBe(200);
        const approvedIds = (approvedGroupRes.json as Array<{ id: string }>).map((o) => o.id);
        expect(approvedIds).toEqual([paidOrd.id]);

        const cancelledGroupRes = await apiReq(
          'GET',
          '/api/v1/admin/orders?statusGroup=CANCELLED&search=admin-ops-delete-order',
          { token: adminToken },
        );
        expect(cancelledGroupRes.status).toBe(200);
        const cancelledIds = (cancelledGroupRes.json as Array<{ id: string }>).map((o) => o.id);
        expect(cancelledIds.sort()).toEqual([cancelledOrd.id, expiredOrd.id].sort());

        // RBAC: tanpa token -> 401, non-admin -> 403
        const noAuthDel = await apiReq('DELETE', `/api/v1/admin/orders/${cancelledOrd.id}`);
        expect(noAuthDel.status).toBe(401);

        const userDel = await apiReq('DELETE', `/api/v1/admin/orders/${cancelledOrd.id}`, {
          token: userToken,
        });
        expect(userDel.status).toBe(403);

        // 404 untuk ID tidak ada
        const notFoundDel = await apiReq('DELETE', '/api/v1/admin/orders/order-tidak-ada-999', {
          token: adminToken,
        });
        expect(notFoundDel.status).toBe(404);

        // 409 untuk order PENDING_PAYMENT dan PAID
        const delPending = await apiReq('DELETE', `/api/v1/admin/orders/${pendingOrd.id}`, {
          token: adminToken,
        });
        expect(delPending.status).toBe(409);

        const delPaid = await apiReq('DELETE', `/api/v1/admin/orders/${paidOrd.id}`, {
          token: adminToken,
        });
        expect(delPaid.status).toBe(409);

        // 200 untuk CANCELLED & EXPIRED
        const delCancelled = await apiReq('DELETE', `/api/v1/admin/orders/${cancelledOrd.id}`, {
          token: adminToken,
        });
        expect(delCancelled.status).toBe(200);
        expect(delCancelled.json).toEqual({ deleted: true, id: cancelledOrd.id });

        const delExpired = await apiReq('DELETE', `/api/v1/admin/orders/${expiredOrd.id}`, {
          token: adminToken,
        });
        expect(delExpired.status).toBe(200);
        expect(delExpired.json).toEqual({ deleted: true, id: expiredOrd.id });

        // Pastikan benar-benar terhapus di DB
        const remaining = await db.order.findMany({
          where: { id: { in: [cancelledOrd.id, expiredOrd.id] } },
        });
        expect(remaining).toHaveLength(0);

        // Audit log tercatat
        const auditRes = await apiReq('GET', '/api/v1/admin/audit-logs?entityType=Order&limit=20', {
          token: adminToken,
        });
        expect(auditRes.status).toBe(200);
        const auditList = auditRes.json as Array<{ action: string; entityId: string }>;
        expect(
          auditList.some(
            (a) => a.action === 'ADMIN_ORDER_DELETED' && a.entityId === cancelledOrd.id,
          ),
        ).toBe(true);
        expect(
          auditList.some((a) => a.action === 'ADMIN_ORDER_DELETED' && a.entityId === expiredOrd.id),
        ).toBe(true);
      } finally {
        await db.order.deleteMany({ where: { userId: customer.id } });
        await db.weeklyPackage.deleteMany({ where: { id: pkg.id } });
        await db.user.deleteMany({ where: { id: customer.id } });
      }
    });
  });
});
