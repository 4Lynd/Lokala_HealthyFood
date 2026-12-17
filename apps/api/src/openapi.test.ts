import { readFileSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { PrismaClient } from '@lokala/db';
import { PROOF_DIR } from './modules/courier/trips/proof-storage';
import {
  AddressResponseSchema,
  AdminAuditLogItemSchema,
  AdminDeliveryQuoteResponseSchema,
  AdminOrderItemSchema,
  AdminOverviewResponseSchema,
  AdminUserItemSchema,
  AssignmentGenerateResponseSchema,
  AssignmentListResponseSchema,
  CourierDeliveriesResponseSchema,
  OrderResponseSchema,
  PackageResponseSchema,
  PaymentInstructionResponseSchema,
  PayResponseSchema,
  RefundResponseSchema,
  StopPatchResponseSchema,
  TripCompleteResponseSchema,
  TripCreateResponseSchema,
  TripRoutesResponseSchema,
  TripSelectRouteResponseSchema,
} from '@lokala/shared';
import { ErrorResponseSchema } from './lib/openapi';
import { AuthTokenWithUserResponseSchema } from './modules/auth/auth.route';
import {
  OrderDetailResponseSchema,
  OrderNoteResponseSchema,
} from './modules/orders/orders.route';
import { PackageDetailResponseSchema } from './modules/packages/packages.route';
import { InvoiceDetailResponseSchema } from './modules/payments/invoice.route';
import {
  AdminRefundActionResponseSchema,
  AdminRefundListItemSchema,
} from './modules/payments/refunds.route';
import {
  AdminSettingsMapResponseSchema,
  AdminSettingsPatchResponseSchema,
} from './modules/settings/settings.route';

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
        parameters?: Array<{ name?: string; in?: string; required?: boolean }>;
        responses?: Record<
          string,
          {
            content?: Record<string, { schema?: Record<string, unknown> }>;
          }
        >;
      }
    >
  >;
};

const createdOrderIds: string[] = [];
const savedSettingsBackup: Array<{ key: string; existed: boolean; value: unknown }> = [];

async function backupAndSetSetting(key: string, value: unknown): Promise<void> {
  const existing = await db.setting.findUnique({ where: { key } });
  savedSettingsBackup.push({
    key,
    existed: Boolean(existing),
    value: existing ? existing.value : null,
  });
  await db.setting.upsert({
    where: { key },
    create: { key, value: value as object },
    update: { value: value as object },
  });
}

async function restoreSettings(): Promise<void> {
  for (const entry of savedSettingsBackup.reverse()) {
    if (entry.existed) {
      await db.setting.update({
        where: { key: entry.key },
        data: { value: entry.value as object },
      });
    } else {
      await db.setting.deleteMany({ where: { key: entry.key } });
    }
  }
}

async function cleanup(): Promise<void> {
  if (createdOrderIds.length > 0) {
    await db.refundItem.deleteMany({ where: { refund: { orderDay: { orderId: { in: createdOrderIds } } } } });
    await db.refund.deleteMany({ where: { orderDay: { orderId: { in: createdOrderIds } } } });
    await db.invoice.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.orderDay.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  }
  for (const email of [ADMIN_EMAIL, USER_EMAIL]) {
    await db.address.deleteMany({ where: { user: { email } } });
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

describe('OpenAPI (health, auth, packages, address, orders, payments, invoice, cancel)', () => {
  let adminToken = '';
  let userToken = '';
  let userId = '';
  let createdPackageId = '';
  let createdDayId = '';
  let orderIdForQris = '';
  let orderDayIdForCancel = '';
  let orderIdForVa = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('./index');
    app = mod.app;

    await cleanup();

    await backupAndSetSetting('depot', {
      latitude: -7.5755,
      longitude: 110.8243,
      address: 'Depot Surakarta',
    });
    await backupAndSetSetting('free_delivery_radius_km', 0);
    await backupAndSetSetting('delivery_fee_per_km', 2000);
    await backupAndSetSetting('max_delivery_radius_km', null);

    const { hashPassword } = await import('./lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' },
    });
    const createdUser = await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER' },
      select: { id: true },
    });
    userId = createdUser.id;
  });

  afterAll(async () => {
    await cleanup();
    await restoreSettings();
    await db.$disconnect();
  });

  it('GET /openapi.json mengembalikan spec 3.0 lengkap untuk 57 operasi', async () => {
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
      '/api/v1/auth/google': ['post'],
      '/api/v1/refresh': ['post'],
      '/api/v1/logout': ['post'],
      '/api/v1/me': ['get'],
      '/api/v1/me/profile': ['patch'],
      '/api/v1/admin-check': ['get'],
      '/api/v1/public/menu-today': ['get'],
      '/api/v1/public/menus': ['get'],
      '/api/v1/packages': ['get'],
      '/api/v1/admin/packages': ['get', 'post'],
      '/api/v1/admin/packages/{id}': ['get', 'patch', 'delete'],
      '/api/v1/admin/packages/{id}/publish': ['patch'],
      '/api/v1/admin/packages/{id}/unpublish': ['patch'],
      '/api/v1/admin/packages/{id}/photo': ['post'],
      '/api/v1/admin/packages/{id}/days': ['post'],
      '/api/v1/admin/packages/{id}/days/{dayId}': ['patch', 'delete'],
      '/api/v1/admin/packages/{id}/days/{dayId}/photo': ['post'],
      '/api/v1/menu-photos/{filename}': ['get'],
      '/api/v1/menus': ['get'],
      '/api/v1/menus/{id}': ['get'],
      '/api/v1/admin/menus': ['get', 'post'],
      '/api/v1/admin/menus/{id}': ['patch', 'delete'],
      '/api/v1/admin/menus/{id}/photo': ['post'],
      '/api/v1/admin/settings': ['get', 'patch'],
      '/api/v1/admin/settings/delivery-quote': ['post'],
      '/api/v1/admin/settings/qris': ['get', 'post'],
      '/api/v1/admin/assignments': ['get'],
      '/api/v1/admin/assignments/generate': ['post'],
      '/api/v1/admin/assignments/reports': ['get'],
      '/api/v1/admin/assignments/reports/stops/{id}/proof': ['get'],
      '/api/v1/admin/assignments/{id}': ['patch'],
      '/api/v1/admin/refunds': ['get', 'patch'],
      '/api/v1/admin/overview': ['get'],
      '/api/v1/admin/orders': ['get'],
      '/api/v1/admin/orders/{id}': ['delete'],
      '/api/v1/admin/orders/{id}/payment/confirm': ['post'],
      '/api/v1/admin/orders/{id}/payment/reject': ['post'],
      '/api/v1/admin/users': ['get', 'post'],
      '/api/v1/admin/users/{id}': ['patch'],
      '/api/v1/admin/audit-logs': ['get'],
      '/api/v1/me/address': ['get', 'put'],
      '/api/v1/orders': ['get', 'post'],
      '/api/v1/orders/{id}': ['get'],
      '/api/v1/orders/{id}/cancel': ['post'],
      '/api/v1/orders/{id}/days/{dayId}/note': ['put'],
      '/api/v1/orders/{id}/pay': ['post'],
      '/api/v1/orders/{id}/payment': ['get'],
      '/api/v1/orders/{id}/payment/qris': ['get'],
      '/api/v1/orders/{id}/payment/proof': ['get', 'post'],
      '/api/v1/orders/{id}/invoice': ['get'],
      '/api/v1/invoices/{id}/download': ['get'],
      '/api/v1/orders/{id}/days/{dayId}/cancel': ['post'],
      '/api/v1/chef/recap': ['get'],
      '/api/v1/chef/days/{id}/start': ['post'],
      '/api/v1/chef/days/{id}/ready': ['post'],
      '/api/v1/courier/deliveries': ['get'],
      '/api/v1/courier/trips': ['post'],
      '/api/v1/courier/trips/{id}/routes': ['get'],
      '/api/v1/courier/trips/{id}/select-route': ['post'],
      '/api/v1/courier/trips/{id}/complete': ['post'],
      '/api/v1/courier/stops/{id}': ['patch'],
      '/api/v1/courier/stops/{id}/proof': ['get'],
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
    expect(operationCount).toBe(78);

    const paymentProofGetOp = doc.paths['/api/v1/orders/{id}/payment/proof']?.get;
    expect(paymentProofGetOp?.responses?.['200']?.content?.['image/jpeg']?.schema).toEqual({
      type: 'string',
      format: 'binary',
    });

    const paymentProofPostSchema =
      doc.paths['/api/v1/orders/{id}/payment/proof']?.post?.responses?.['200']?.content?.[
        'application/json'
      ]?.schema;
    const proofProps =
      paymentProofPostSchema &&
      typeof paymentProofPostSchema === 'object' &&
      'properties' in paymentProofPostSchema &&
      typeof paymentProofPostSchema.properties === 'object' &&
      paymentProofPostSchema.properties !== null
        ? paymentProofPostSchema.properties
        : {};
    expect('filePath' in proofProps).toBe(false);

    const proofOp = doc.paths['/api/v1/courier/stops/{id}/proof']?.get;
    expect(proofOp?.responses?.['200']?.content?.['image/jpeg']?.schema).toEqual({
      type: 'string',
      format: 'binary',
    });
    expect(Object.keys(proofOp?.responses ?? {}).sort()).toEqual(['200', '401', '403', '404']);

    const tripCreateOp = doc.paths['/api/v1/courier/trips']?.post;
    expect(Object.keys(tripCreateOp?.responses ?? {}).sort()).toEqual([
      '201',
      '400',
      '401',
      '403',
      '409',
      '500',
    ]);

    const invoiceSchema =
      doc.paths['/api/v1/orders/{id}/invoice']?.get?.responses?.['200']?.content?.[
        'application/json'
      ]?.schema;
    const invoiceProps = (invoiceSchema as { properties?: Record<string, unknown> } | undefined)
      ?.properties;
    expect(invoiceProps).toBeTruthy();
    expect('pdfPath' in (invoiceProps ?? {})).toBe(false);

    const adminCheck = doc.paths['/api/v1/admin-check']?.get;
    expect(adminCheck?.description).toContain('pengujian');
    expect(Object.keys(adminCheck?.responses ?? {}).sort()).toEqual(['200', '401', '403']);

    const downloadOp = doc.paths['/api/v1/invoices/{id}/download']?.get;
    expect(downloadOp?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'token', in: 'query', required: true }),
        expect.objectContaining({ name: 'exp', in: 'query', required: true }),
      ]),
    );
    expect(downloadOp?.responses?.['200']?.content?.['application/pdf']?.schema).toEqual({
      type: 'string',
      format: 'binary',
    });
    expect(Object.keys(downloadOp?.responses ?? {}).sort()).toEqual(['200', '401', '404']);

    const here = dirname(fileURLToPath(import.meta.url));
    const generatedSchema = readFileSync(
      resolve(here, '../../../packages/api-types/src/schema.d.ts'),
      'utf8',
    );
    for (const path of Object.keys(expectedPaths)) {
      expect(generatedSchema).toContain(`"${path}"`);
    }
  });

  it('respons nyata seluruh endpoint OpenAPI-1 & OpenAPI-2 lolos safeParse skema terdaftar', async () => {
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

    // Paket berlaku minggu depan agar cut-off Senin belum lewat.
    const nextMonday = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const weekStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const weekEnd = new Date(nextMonday.getTime() + 7 * 24 * 60 * 60 * 1000);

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
        weekStart: weekStart.toISOString(),
        weekEnd: weekEnd.toISOString(),
        deliveryDays: 6,
        packageDays: [
          {
            dayOfWeek: 6,
            mealSlot: 'LUNCH',
            price: 45000,
            menuName: 'Menu Sabtu Siang',
            packageItems: [{ menuItemName: 'Nasi', itemPrice: 10000 }],
          },
          {
            dayOfWeek: 6,
            mealSlot: 'DINNER',
            price: 50000,
            menuName: 'Menu Sabtu Malam',
            packageItems: [{ menuItemName: 'Sup', itemPrice: 12000 }],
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

    // PUT /me/address
    const addrRes = await rawRequest('PUT', '/api/v1/me/address', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        label: 'Rumah',
        street: 'Jl. Slamet Riyadi No. 10',
        city: 'Surakarta',
        postalCode: '57111',
      }),
    });
    expect(addrRes.status).toBe(200);
    expect(AddressResponseSchema.safeParse(addrRes.json).success).toBe(true);

    const getAddrRes = await rawRequest('GET', '/api/v1/me/address', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(getAddrRes.status).toBe(200);
    expect(AddressResponseSchema.safeParse(getAddrRes.json).success).toBe(true);

    // Pastikan jarak > 0 dari depot agar ongkir > 0 pada POST /orders.
    await db.address.updateMany({
      where: { userId, isDefault: true },
      data: { latitude: -7.55, longitude: 110.85 },
    });

    // POST /orders dengan dua sesi, quantity > 1, dan ongkir > 0.
    const createOrder1 = await rawRequest('POST', '/api/v1/orders', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        weeklyPackageId: createdPackageId,
        days: [
          { dayOfWeek: 6, mealSlot: 'LUNCH', quantity: 2 },
          { dayOfWeek: 6, mealSlot: 'DINNER', quantity: 3 },
        ],
      }),
    });
    expect(createOrder1.status).toBe(201);
    const parsedOrder1 = OrderResponseSchema.safeParse(createOrder1.json);
    expect(parsedOrder1.success).toBe(true);
    if (!parsedOrder1.success) return;
    expect(parsedOrder1.data.deliveryFee).toBeGreaterThan(0);
    expect(parsedOrder1.data.orderDays.length).toBe(2);
    orderIdForQris = parsedOrder1.data.id;
    orderDayIdForCancel = parsedOrder1.data.orderDays[0]?.id ?? '';
    createdOrderIds.push(orderIdForQris);

    // GET /orders/:id tanpa payment
    const getOrderNoPay = await rawRequest('GET', `/api/v1/orders/${orderIdForQris}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(getOrderNoPay.status).toBe(200);
    const parsedNoPay = OrderDetailResponseSchema.safeParse(getOrderNoPay.json);
    expect(parsedNoPay.success).toBe(true);
    if (parsedNoPay.success) {
      expect(parsedNoPay.data.payment).toBeNull();
    }

    // PUT /orders/:id/days/:dayId/note
    const noteRes = await rawRequest(
      'PUT',
      `/api/v1/orders/${orderIdForQris}/days/${orderDayIdForCancel}/note`,
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ note: 'Tidak pedas' }),
      },
    );
    expect(noteRes.status).toBe(200);
    expect(OrderNoteResponseSchema.safeParse(noteRes.json).success).toBe(true);

    // POST /orders/:id/pay (QRIS)
    const payQris = await rawRequest('POST', `/api/v1/orders/${orderIdForQris}/pay`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ method: 'QRIS' }),
    });
    expect(payQris.status).toBe(201);
    const parsedPayQris = PayResponseSchema.safeParse(payQris.json);
    expect(parsedPayQris.success).toBe(true);

    // GET /orders/:id/payment
    const getOrderPayment = await rawRequest('GET', `/api/v1/orders/${orderIdForQris}/payment`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(getOrderPayment.status).toBe(200);
    expect(PaymentInstructionResponseSchema.safeParse(getOrderPayment.json).success).toBe(true);

    // GET /orders/:id dengan payment
    const getOrderWithPay = await rawRequest('GET', `/api/v1/orders/${orderIdForQris}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(getOrderWithPay.status).toBe(200);
    const parsedWithPay = OrderDetailResponseSchema.safeParse(getOrderWithPay.json);
    expect(parsedWithPay.success).toBe(true);
    if (parsedWithPay.success) {
      expect(parsedWithPay.data.payment).not.toBeNull();
    }

    // Order kedua untuk VA
    const createOrder2 = await rawRequest('POST', '/api/v1/orders', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        weeklyPackageId: createdPackageId,
        days: [{ dayOfWeek: 6, mealSlot: 'LUNCH', quantity: 1 }],
      }),
    });
    expect(createOrder2.status).toBe(201);
    const parsedOrder2 = OrderResponseSchema.safeParse(createOrder2.json);
    expect(parsedOrder2.success).toBe(true);
    if (!parsedOrder2.success) return;
    orderIdForVa = parsedOrder2.data.id;
    createdOrderIds.push(orderIdForVa);

    // POST /orders/:id/pay (VA)
    const payVa = await rawRequest('POST', `/api/v1/orders/${orderIdForVa}/pay`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ method: 'VA', bank: 'bca' }),
    });
    expect(payVa.status).toBe(201);
    expect(PayResponseSchema.safeParse(payVa.json).success).toBe(true);

    // GET /orders
    const listOrders = await rawRequest('GET', '/api/v1/orders', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(listOrders.status).toBe(200);
    expect(z.array(OrderDetailResponseSchema).safeParse(listOrders.json).success).toBe(true);

    // Tandai order1 PAID + buat invoice untuk uji GET /orders/:id/invoice & POST /cancel
    await db.order.update({
      where: { id: orderIdForQris },
      data: { status: 'PAID' },
    });
    await db.payment.update({
      where: { orderId: orderIdForQris },
      data: { status: 'PAID', paidAt: new Date() },
    });
    await db.invoice.create({
      data: {
        orderId: orderIdForQris,
        invoiceNo: `INV/2026/12/OPENAPI-${Date.now()}`,
        amount: parsedOrder1.data.totalAmount,
      },
    });

    const invRes = await rawRequest('GET', `/api/v1/orders/${orderIdForQris}/invoice`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(invRes.status).toBe(200);
    expect('pdfPath' in (invRes.json as Record<string, unknown>)).toBe(false);
    expect(InvoiceDetailResponseSchema.safeParse(invRes.json).success).toBe(true);

    const cancelRes = await rawRequest(
      'POST',
      `/api/v1/orders/${orderIdForQris}/days/${orderDayIdForCancel}/cancel`,
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ reason: 'Uji skema refund' }),
      },
    );
    expect(cancelRes.status).toBe(201);
    const parsedCancel = RefundResponseSchema.safeParse(cancelRes.json);
    expect(parsedCancel.success).toBe(true);

    // Uji skema OpenAPI untuk admin settings, delivery-quote, assignments, dan refunds
    const getSettingsRes = await rawRequest('GET', '/api/v1/admin/settings', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(getSettingsRes.status).toBe(200);
    expect(AdminSettingsMapResponseSchema.safeParse(getSettingsRes.json).success).toBe(true);

    const patchSettingsRes = await rawRequest('PATCH', '/api/v1/admin/settings', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ delivery_fee_per_km: 2000 }),
    });
    expect(patchSettingsRes.status).toBe(200);
    expect(AdminSettingsPatchResponseSchema.safeParse(patchSettingsRes.json).success).toBe(true);

    const quoteRes = await rawRequest('POST', '/api/v1/admin/settings/delivery-quote', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ latitude: -7.55, longitude: 110.85 }),
    });
    expect(quoteRes.status).toBe(200);
    expect(AdminDeliveryQuoteResponseSchema.safeParse(quoteRes.json).success).toBe(true);

    const listAssignRes = await rawRequest(
      'GET',
      '/api/v1/admin/assignments?date=2026-12-12',
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(listAssignRes.status).toBe(200);
    expect(AssignmentListResponseSchema.safeParse(listAssignRes.json).success).toBe(true);

    const emptyFutureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const genAssignRes = await rawRequest('POST', '/api/v1/admin/assignments/generate', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ date: emptyFutureDate }),
    });
    expect(genAssignRes.status).toBe(200);
    expect(AssignmentGenerateResponseSchema.safeParse(genAssignRes.json).success).toBe(true);

    const listRefundsRes = await rawRequest('GET', '/api/v1/admin/refunds', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(listRefundsRes.status).toBe(200);
    expect(z.array(AdminRefundListItemSchema).safeParse(listRefundsRes.json).success).toBe(true);

    if (parsedCancel.success) {
      const approveRefundRes = await rawRequest('PATCH', '/api/v1/admin/refunds', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ refundId: parsedCancel.data.id, action: 'APPROVE' }),
      });
      expect(approveRefundRes.status).toBe(200);
      expect(AdminRefundActionResponseSchema.safeParse(approveRefundRes.json).success).toBe(true);
    }

    // Uji skema OpenAPI untuk modul operasional admin (overview, orders, users, audit-logs)
    const overviewRes = await rawRequest('GET', '/api/v1/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(overviewRes.status).toBe(200);
    expect(AdminOverviewResponseSchema.safeParse(overviewRes.json).success).toBe(true);

    const adminOrdersRes = await rawRequest('GET', '/api/v1/admin/orders', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminOrdersRes.status).toBe(200);
    expect(z.array(AdminOrderItemSchema).safeParse(adminOrdersRes.json).success).toBe(true);

    const adminUsersRes = await rawRequest('GET', '/api/v1/admin/users', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminUsersRes.status).toBe(200);
    expect(z.array(AdminUserItemSchema).safeParse(adminUsersRes.json).success).toBe(true);

    const adminAuditRes = await rawRequest('GET', '/api/v1/admin/audit-logs?limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminAuditRes.status).toBe(200);
    expect(z.array(AdminAuditLogItemSchema).safeParse(adminAuditRes.json).success).toBe(true);
  });

  it('menolak body kosong, bukan JSON, dan JSON rusak dengan 400 VALIDATION_ERROR di endpoint terkonversi', async () => {
    const postOrPutRequiredTargets: Array<{ method: string; path: string; token?: string }> = [
      { method: 'POST', path: '/api/v1/register' },
      { method: 'POST', path: '/api/v1/login' },
      { method: 'POST', path: '/api/v1/refresh' },
      { method: 'POST', path: '/api/v1/logout' },
      { method: 'POST', path: '/api/v1/admin/packages', token: adminToken },
      { method: 'POST', path: `/api/v1/admin/packages/${createdPackageId}/days`, token: adminToken },
      { method: 'POST', path: '/api/v1/admin/settings/delivery-quote', token: adminToken },
      { method: 'POST', path: '/api/v1/admin/assignments/generate', token: adminToken },
      { method: 'PATCH', path: '/api/v1/admin/refunds', token: adminToken },
      { method: 'POST', path: '/api/v1/admin/users', token: adminToken },
      { method: 'PATCH', path: '/api/v1/admin/users/dummy-id', token: adminToken },
      { method: 'POST', path: '/api/v1/admin/orders/dummy-id/payment/reject', token: adminToken },
      { method: 'PUT', path: '/api/v1/me/address', token: userToken },
      { method: 'POST', path: '/api/v1/orders', token: userToken },
      { method: 'POST', path: `/api/v1/orders/${orderIdForVa}/pay`, token: userToken },
    ];

    const partialJsonTargets: Array<{ method: string; path: string; token: string }> = [
      { method: 'PATCH', path: `/api/v1/admin/packages/${createdPackageId}`, token: adminToken },
      {
        method: 'PATCH',
        path: `/api/v1/admin/packages/${createdPackageId}/days/${createdDayId}`,
        token: adminToken,
      },
      {
        method: 'PUT',
        path: `/api/v1/orders/${orderIdForQris}/days/${orderDayIdForCancel}/note`,
        token: userToken,
      },
      {
        method: 'POST',
        path: `/api/v1/orders/${orderIdForQris}/days/${orderDayIdForCancel}/cancel`,
        token: userToken,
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

    const fullBadPayloads: Array<{
      label: string;
      headers: Record<string, string>;
      body?: string;
    }> = [
      ...jsonBadPayloads,
      { label: 'tanpa body dan tanpa Content-Type', headers: {} },
      { label: 'bukan JSON (text/plain)', headers: { 'Content-Type': 'text/plain' }, body: 'bukan-json' },
    ];

    const cases = [
      ...postOrPutRequiredTargets.flatMap((target) =>
        fullBadPayloads.map((payload) => ({ target, payload })),
      ),
      ...partialJsonTargets.flatMap((target) =>
        jsonBadPayloads.map((payload) => ({ target, payload })),
      ),
    ];

    for (const { target, payload } of cases) {
      const headers: Record<string, string> = {
        ...payload.headers,
        'x-rate-limit-key': `openapi-bad-${Date.now()}-${Math.random()}`,
      };
      if (target.token) {
        headers.Authorization = `Bearer ${target.token}`;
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

  it('safeParse respons nyata modul courier/trips terhadap skema OpenAPI', async () => {
    const { hashPassword } = await import('./lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);
    const courierEmail = 'openapi-test-courier@example.com';

    const courier = await db.user.create({
      data: { email: courierEmail, passwordHash, role: 'COURIER', name: 'OpenAPI Kurir' },
    });

    const weekStart = new Date('2027-06-07T00:00:00Z');
    const weekEnd = new Date('2027-06-13T23:59:59Z');
    const monday = '2027-06-07';

    const order = await db.order.create({
      data: {
        userId,
        weeklyPackageId: createdPackageId,
        status: 'PAID',
        totalAmount: 50000,
        deliveryFee: 0,
        weekStart,
        weekEnd,
      },
    });
    const orderDay = await db.orderDay.create({
      data: {
        orderId: order.id,
        dayOfWeek: 1,
        mealSlot: 'LUNCH',
        quantity: 1,
        status: 'READY',
        dayPrice: 50000,
      },
    });
    await db.courierAssignment.create({
      data: { orderId: order.id, orderDayId: orderDay.id, courierId: courier.id },
    });

    let createdTripId = '';
    try {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-06-07T10:30:00+07:00'));

      const loginRes = await rawRequest('POST', '/api/v1/login', {
        headers: {
          'Content-Type': 'application/json',
          'x-rate-limit-key': `openapi-courier-login-${Date.now()}`,
        },
        body: JSON.stringify({ email: courierEmail, password: TEST_PASSWORD }),
      });
      expect(loginRes.status).toBe(200);
      const courierToken = (loginRes.json as { accessToken: string }).accessToken;

      const delivRes = await rawRequest('GET', `/api/v1/courier/deliveries?date=${monday}`, {
        headers: { Authorization: `Bearer ${courierToken}` },
      });
      expect(delivRes.status).toBe(200);
      expect(CourierDeliveriesResponseSchema.safeParse(delivRes.json).success).toBe(true);

      const createRes = await rawRequest('POST', '/api/v1/courier/trips', {
        headers: {
          Authorization: `Bearer ${courierToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ date: monday, slot: 'LUNCH' }),
      });
      expect(createRes.status).toBe(201);
      const parsedCreate = TripCreateResponseSchema.safeParse(createRes.json);
      expect(parsedCreate.success).toBe(true);
      if (!parsedCreate.success) return;

      createdTripId = parsedCreate.data.trip.id;
      const stopId = parsedCreate.data.stops[0]?.id ?? '';

      const routesRes = await rawRequest('GET', `/api/v1/courier/trips/${createdTripId}/routes`, {
        headers: { Authorization: `Bearer ${courierToken}` },
      });
      expect(routesRes.status).toBe(200);
      expect(TripRoutesResponseSchema.safeParse(routesRes.json).success).toBe(true);

      const selectRes = await rawRequest(
        'POST',
        `/api/v1/courier/trips/${createdTripId}/select-route`,
        {
          headers: {
            Authorization: `Bearer ${courierToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ option: 'A' }),
        },
      );
      expect(selectRes.status).toBe(200);
      expect(TripSelectRouteResponseSchema.safeParse(selectRes.json).success).toBe(true);

      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const form = new FormData();
      form.append('status', 'DELIVERED');
      form.append('photo', new File([pngBytes], 'proof.png', { type: 'image/png' }));

      const patchResRaw = await app.fetch(
        new Request(`http://localhost/api/v1/courier/stops/${stopId}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${courierToken}` },
          body: form,
        }),
      );
      expect(patchResRaw.status).toBe(200);
      const patchJson = (await patchResRaw.json()) as unknown;
      expect(StopPatchResponseSchema.safeParse(patchJson).success).toBe(true);

      const completeRes = await rawRequest(
        'POST',
        `/api/v1/courier/trips/${createdTripId}/complete`,
        {
          headers: { Authorization: `Bearer ${courierToken}` },
        },
      );
      expect(completeRes.status).toBe(200);
      expect(TripCompleteResponseSchema.safeParse(completeRes.json).success).toBe(true);
    } finally {
      vi.useRealTimers();
      if (createdTripId) {
        const stops = await db.tripStop.findMany({
          where: { tripId: createdTripId, proofPhotoPath: { not: null } },
          select: { proofPhotoPath: true },
        });
        for (const s of stops) {
          if (s.proofPhotoPath) {
            await unlink(join(PROOF_DIR, s.proofPhotoPath)).catch(() => undefined);
          }
        }
        await db.routeOption.deleteMany({ where: { tripId: createdTripId } });
        await db.tripStop.deleteMany({ where: { tripId: createdTripId } });
        await db.trip.deleteMany({ where: { id: createdTripId } });
      }
      await db.courierAssignment.deleteMany({ where: { courierId: courier.id } });
      await db.orderDay.deleteMany({ where: { orderId: order.id } });
      await db.order.deleteMany({ where: { id: order.id } });
      await db.refreshToken.deleteMany({ where: { userId: courier.id } });
      await db.user.deleteMany({ where: { id: courier.id } });
    }
  });
});
