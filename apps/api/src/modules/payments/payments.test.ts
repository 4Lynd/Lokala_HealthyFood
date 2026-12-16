import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { mockPaymentHook } from '../../lib/payment-providers/mock-payment-provider';
import { makeSignedUrl } from './invoice';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const USER_A_EMAIL = 'pay-test-user-a@example.com';
const USER_B_EMAIL = 'pay-test-user-b@example.com';
const ADMIN_EMAIL = 'pay-test-admin@example.com';
const TEST_PASSWORD = 'TestPassword123!';
const WEBHOOK_SECRET = 'test-webhook-secret';

const testState: {
  userAAccessToken?: string;
  userBAccessToken?: string;
  adminAccessToken?: string;
  packageId?: string;
  orderAId?: string;
  orderBPendingId?: string;
  providerRefA?: string;
} = {};

let originalCutOff: { hour: number; minute: number; timezone: string } | null = null;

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

async function getAuth(path: string, token?: string) {
  const h: Record<string, string> = {};
  if (token) h.Authorization = `Bearer ${token}`;
  return request('GET', path, undefined, h);
}

async function login(email: string, password: string) {
  return postAuth('/api/v1/login', { email, password });
}

function makeWeekRange() {
  const now = Date.now();
  const weekStart = new Date(now - 60_000).toISOString();
  const weekEnd = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  return { weekStart, weekEnd };
}

function webhookSignature(rawBody: string): string {
  return createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function cleanupEmails(emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
  await db.invoice.deleteMany({});
  await db.paymentEvent.deleteMany({});
  await db.payment.deleteMany({});
  await db.orderDay.deleteMany({});
  await db.orderNote.deleteMany({});
  await db.order.deleteMany({ where: { weeklyPackageId: { startsWith: 'pay-test-' } } });
  await db.packageItem.deleteMany({});
  await db.packageDay.deleteMany({});
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'pay-test-' } } });
  await db.address.deleteMany({});
  await db.setting.deleteMany({ where: { key: 'invoice_sequence' } });
  await db.setting.deleteMany({ where: { key: 'payment_window_hours' } });
  await db.auditLog.deleteMany({});
}

describe('Payments + Invoice (M5)', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';
    process.env.PAYMENT_PROVIDER = 'mock';
    process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;

    const mod = await import('../../index');
    app = mod.app;

    await cleanupEmails([USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL]);

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    await db.user.create({ data: { email: USER_A_EMAIL, passwordHash, role: 'USER' } });
    await db.user.create({ data: { email: USER_B_EMAIL, passwordHash, role: 'USER' } });
    await db.user.create({ data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN' } });

    const resA = await login(USER_A_EMAIL, TEST_PASSWORD);
    expect(resA.status).toBe(200);
    testState.userAAccessToken = (resA.body as { accessToken: string }).accessToken;

    const resB = await login(USER_B_EMAIL, TEST_PASSWORD);
    expect(resB.status).toBe(200);
    testState.userBAccessToken = (resB.body as { accessToken: string }).accessToken;

    const resAdmin = await login(ADMIN_EMAIL, TEST_PASSWORD);
    expect(resAdmin.status).toBe(200);
    testState.adminAccessToken = (resAdmin.body as { accessToken: string }).accessToken;

    const { weekStart, weekEnd } = makeWeekRange();
    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'pay-test-package-001',
        name: 'pay-test-paket',
        price: 0,
        isPublished: true,
        weekStart: new Date(weekStart),
        weekEnd: new Date(weekEnd),
        deliveryDays: 7,
        packageDays: {
          create: [
            {
              dayOfWeek: 4,
              mealSlot: 'LUNCH',
              price: 40000,
              menuName: 'Menu Kamis',
              packageItems: {
                create: [
                  { menuItemName: 'Nasi', itemPrice: 10000 },
                  { menuItemName: 'Ayam', itemPrice: 20000 },
                ],
              },
            },
            {
              dayOfWeek: 5,
              mealSlot: 'LUNCH',
              price: 45000,
              menuName: 'Menu Jumat',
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
    });
    testState.packageId = pkg.id;

    await db.address.create({
      data: {
        userId: (await db.user.findUnique({ where: { email: USER_A_EMAIL } }))!.id,
        label: 'Rumah A',
        street: 'Jl. Test A No. 1',
        city: 'Jakarta',
        postalCode: '10110',
        latitude: -6.2088,
        longitude: 106.8456,
        isDefault: true,
      },
    });

    const userB = await db.user.findUnique({ where: { email: USER_B_EMAIL } });
    if (!userB) throw new Error('User B tidak ditemukan');
    await db.address.create({
      data: {
        userId: userB.id,
        label: 'Rumah B',
        street: 'Jl. Test B No. 2',
        city: 'Jakarta',
        postalCode: '10120',
        latitude: -6.1754,
        longitude: 106.8272,
        isDefault: true,
      },
    });

    const existingCutOff = await db.setting.findUnique({ where: { key: "cut_off_time" } });
    if (existingCutOff) {
      originalCutOff = existingCutOff.value as { hour: number; minute: number; timezone: string };
    }
    await db.setting.upsert({
      where: { key: "cut_off_time" },
      update: { value: { hour: 23, minute: 59, timezone: "Asia/Jakarta" } },
      create: {
        key: "cut_off_time",
        value: { hour: 23, minute: 59, timezone: "Asia/Jakarta" },
        description: "cut-off for payments tests",
      },
    });

    await db.setting.upsert({
      where: { key: 'invoice_sequence' },
      update: { value: { year: 2026, month: 12, lastNumber: 0 } },
      create: {
        key: 'invoice_sequence',
        value: { year: 2026, month: 12, lastNumber: 0 },
        description: 'Invoice sequence for payments tests',
      },
    });
  });

  afterAll(async () => {
    mockPaymentHook.clear();
    await cleanupEmails([USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL]);
    if (originalCutOff !== null) {
      await db.setting.upsert({
        where: { key: "cut_off_time" },
        update: { value: originalCutOff },
        create: {
          key: "cut_off_time",
          value: originalCutOff,
          description: "cut-off pemesanan harian (WIB)",
        },
      });
    } else {
      await db.setting.deleteMany({ where: { key: "cut_off_time" } });
    }
    await db.$disconnect();
  });

  describe('POST /orders/:id/pay', () => {
    it('401 tanpa token', async () => {
      const res = await postAuth('/api/v1/orders/dummy-id/pay', { method: 'QRIS' });
      expect(res.status).toBe(401);
    });

    it('403 untuk peran bukan USER (ADMIN)', async () => {
      const res = await postAuth(
        '/api/v1/orders/dummy-id/pay',
        { method: 'QRIS' },
        testState.adminAccessToken,
      );
      expect(res.status).toBe(403);
    });

    it('404 order tidak ditemukan', async () => {
      const res = await postAuth(
        '/api/v1/orders/non-existent-id/pay',
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(404);
    });

    it('201 buat pembayaran QRIS, total dari server (integer)', async () => {
      const orderRes = await postAuth(
        '/api/v1/orders',
        {
          weeklyPackageId: testState.packageId,
          days: [
            { dayOfWeek: 4, mealSlot: 'LUNCH' },
            { dayOfWeek: 5, mealSlot: 'LUNCH' },
          ],
        },
        testState.userAAccessToken,
      );
      expect(orderRes.status).toBe(201);
      testState.orderAId = (orderRes.body as { id: string }).id;

      const res = await postAuth(
        `/api/v1/orders/${testState.orderAId}/pay`,
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(201);
      const body = res.body as {
        paymentId: string; method: string; amount: number; providerRef: string;
        qrString: string | null; vaNumber: string | null; expiredAt: string;
      };
      expect(body.method).toBe('QRIS');
      expect(Number.isInteger(body.amount)).toBe(true);
      expect(body.amount).toBeGreaterThan(0);
      expect(body.providerRef).toBeTruthy();
      expect(body.qrString).toBeTruthy();
      expect(body.vaNumber).toBeNull();
      testState.providerRefA = body.providerRef;

      // Order masih PENDING_PAYMENT (belum lunas dari webhook).
      const order = await db.order.findUnique({ where: { id: testState.orderAId } });
      expect(order!.status).toBe('PENDING_PAYMENT');
    });

    it('409 order sudah ada pembayaran', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderAId}/pay`,
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(409);
    });

    it('409 order bukan milik user (order B bukan milik A)', async () => {
      // Buat order untuk user B.
      const orderRes = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: testState.packageId, days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }] },
        testState.userBAccessToken,
      );
      expect(orderRes.status).toBe(201);
      const orderBId = (orderRes.body as { id: string }).id;
      testState.orderBPendingId = orderBId;

      // User A coba bayar order B.
      const res = await postAuth(
        `/api/v1/orders/${orderBId}/pay`,
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(res.status).toBe(404);
    });

    it('VA membutuhkan bank, 400 jika tidak diisi', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderBPendingId}/pay`,
        { method: 'VA' },
        testState.userBAccessToken,
      );
      expect(res.status).toBe(400);
    });

    it('201 buat pembayaran VA', async () => {
      const res = await postAuth(
        `/api/v1/orders/${testState.orderBPendingId}/pay`,
        { method: 'VA', bank: 'bca' },
        testState.userBAccessToken,
      );
      expect(res.status).toBe(201);
      const body = res.body as { method: string; vaNumber: string | null; qrString: string | null };
      expect(body.method).toBe('VA');
      expect(body.vaNumber).toBeTruthy();
      expect(body.qrString).toBeNull();
    });
  });

  async function postWebhook(
    eventObj: Record<string, unknown>,
    signatureOverride?: string,
  ) {
    const rawBody = JSON.stringify(eventObj);
    const signature = signatureOverride ?? webhookSignature(rawBody);
    return request('POST', '/api/v1/webhooks/payment', rawBody, {
      'x-signature': signature,
      'Content-Type': 'application/json',
    });
  }

  describe('POST /webhooks/payment', () => {
    it('webhook sukses: payment→PAID, order→PAID, terbit invoice', async () => {
      mockPaymentHook.setPaid(testState.providerRefA!);
      const payment = await db.payment.findUnique({
        where: { providerRef: testState.providerRefA },
        select: { id: true, amount: true },
      });
      expect(payment).not.toBeNull();

      const eventObj = {
        event_id: 'evt-pay-a-001',
        event_type: 'payment.paid',
        order_id: testState.orderAId,
        amount: payment!.amount,
        provider_ref: testState.providerRefA,
        status: 'PAID',
        paid_at: new Date().toISOString(),
      };
      const res = await postWebhook(eventObj);
      expect(res.status).toBe(200);
      expect((res.body as { received: boolean }).received).toBe(true);

      const updated = await db.payment.findUnique({ where: { id: payment!.id } });
      expect(updated!.status).toBe('PAID');
      const order = await db.order.findUnique({ where: { id: testState.orderAId } });
      expect(order!.status).toBe('PAID');
      const invoice = await db.invoice.findUnique({ where: { orderId: testState.orderAId } });
      expect(invoice).not.toBeNull();
      expect(invoice!.invoiceNo).toMatch(/^INV\/\d{4}\/\d{2}\/\d{6}$/);
      expect(invoice!.amount).toBe(payment!.amount);
    });

    it('webhook ganda (event_id sama) tidak menggandakan invoice', async () => {
      mockPaymentHook.setPaid(testState.providerRefA!);
      const existingPayment = await db.payment.findUnique({
        where: { providerRef: testState.providerRefA },
        select: { amount: true },
      });
      expect(existingPayment).not.toBeNull();
      const existingAmount = existingPayment === null ? 0 : existingPayment.amount;
      const eventObj = {
        event_id: 'evt-pay-a-001',
        event_type: 'payment.paid',
        order_id: testState.orderAId,
        amount: existingAmount,
        provider_ref: testState.providerRefA,
        status: 'PAID',
      };
      const res1 = await postWebhook(eventObj);
      expect(res1.status).toBe(200);
      const res2 = await postWebhook(eventObj);
      expect(res2.status).toBe(200);
      expect((res2.body as { duplicate: boolean }).duplicate).toBe(true);

      const count = await db.invoice.count({ where: { orderId: testState.orderAId } });
      expect(count).toBe(1);
    });

    it('signature salah ditolak (401)', async () => {
      const eventObj = {
        event_id: 'evt-bad-sig-001',
        event_type: 'payment.paid',
        order_id: testState.orderAId,
        amount: 1000,
        status: 'PAID',
      };
      const res = await postWebhook(eventObj, 'bad-signature');
      expect(res.status).toBe(401);
      expect((res.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');
    });

    it('amount tidak cocok ditolak (400), payment tetap PENDING', async () => {
      const paymentB = await db.payment.findFirst({
        where: { orderId: testState.orderBPendingId },
        select: { id: true, amount: true, status: true, providerRef: true },
      });
      expect(paymentB).not.toBeNull();
      const ref = paymentB?.providerRef;
      if (!ref) throw new Error('providerRef paymentB kosong');
      mockPaymentHook.setPaid(ref);
      const eventObj = {
        event_id: 'evt-amount-mismatch-001',
        event_type: 'payment.paid',
        order_id: testState.orderBPendingId,
        amount: 999999,
        provider_ref: ref,
        status: 'PAID',
      };
      const res = await postWebhook(eventObj);
      expect(res.status).toBe(400);
      expect((res.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');

      const updated = await db.payment.findUnique({ where: { id: paymentB!.id } });
      expect(updated!.status).toBe('PENDING');
    });

    it('order PENDING tidak bisa unduh nota (404)', async () => {
      const res = await getAuth(`/api/v1/orders/${testState.orderBPendingId}/invoice`, testState.userBAccessToken);
      expect(res.status).toBe(404);
    });
  });

  describe('GET /orders/:id/invoice + download', () => {
    it('order yang sudah lunas punya invoice (200)', async () => {
      const res = await getAuth(`/api/v1/orders/${testState.orderAId}/invoice`, testState.userAAccessToken);
      expect(res.status).toBe(200);
      const body = res.body as { invoiceNo: string; amount: number };
      expect(body.invoiceNo).toMatch(/^INV\/\d{4}\/\d{2}\/\d{6}$/);
      expect(typeof body.amount).toBe('number');
    });

    it('IDOR: user B tidak bisa lihat invoice order A (404)', async () => {
      const res = await getAuth(`/api/v1/orders/${testState.orderAId}/invoice`, testState.userBAccessToken);
      expect(res.status).toBe(404);
    });

    it('ADMIN bisa lihat invoice semua order (200)', async () => {
      const res = await getAuth(`/api/v1/orders/${testState.orderAId}/invoice`, testState.adminAccessToken);
      expect(res.status).toBe(200);
    });

    it('download tanpa token → 401', async () => {
      const invRes = await getAuth(`/api/v1/orders/${testState.orderAId}/invoice`, testState.userAAccessToken);
      const invoice = invRes.body as { id: string };
      const res = await request('GET', `/api/v1/invoices/${invoice.id}/download`);
      expect(res.status).toBe(401);
    });

    it('download dengan signed URL valid → 200 PDF', async () => {
      const invRes = await getAuth(`/api/v1/orders/${testState.orderAId}/invoice`, testState.userAAccessToken);
      const invoice = invRes.body as { id: string };
      const { url, token, expiresAt } = makeSignedUrl(invoice.id);
      expect(url).toContain(`/invoices/${invoice.id}/download`);
      const res = await request('GET', url);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(token).toBeTruthy();
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
    it('download dengan token panjang salah → 401 UNAUTHORIZED (bukan 500)', async () => {
      const invRes = await getAuth(
        `/api/v1/orders/${testState.orderAId}/invoice`,
        testState.userAAccessToken,
      );
      const { id: invoiceId } = z.object({ id: z.string() }).parse(invRes.body);
      const res = await request(
        'GET',
        `/api/v1/invoices/${invoiceId}/download?token=short&exp=9999999999999`,
      );
      expect(res.status).toBe(401);
    });
  });

  describe('Regresi QA: race createPayment, replay webhook konkuren, dan late webhook', () => {
    it('POST /orders/:id/pay paralel menghasilkan satu 201 dan sisanya 409 PAYMENT_ALREADY_EXISTS', async () => {
      const orderRes = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: testState.packageId, days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }] },
        testState.userAAccessToken,
      );
      expect(orderRes.status).toBe(201);
      const { id: orderId } = z.object({ id: z.string() }).parse(orderRes.body);

      const [p1, p2] = await Promise.all([
        postAuth(`/api/v1/orders/${orderId}/pay`, { method: 'QRIS' }, testState.userAAccessToken),
        postAuth(`/api/v1/orders/${orderId}/pay`, { method: 'QRIS' }, testState.userAAccessToken),
      ]);
      expect([p1.status, p2.status].sort((a, b) => a - b)).toEqual([201, 409]);
      const conflictRes = p1.status === 409 ? p1 : p2;
      expect(
        z.object({ error: z.object({ code: z.string() }) }).parse(conflictRes.body).error.code,
      ).toBe('PAYMENT_ALREADY_EXISTS');
    });

    it('dua webhook identik paralel keduanya membalas 200 tanpa deadlock dan hanya satu invoice terbit', async () => {
      const orderRes = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: testState.packageId, days: [{ dayOfWeek: 5, mealSlot: 'LUNCH' }] },
        testState.userAAccessToken,
      );
      expect(orderRes.status).toBe(201);
      const { id: orderId } = z.object({ id: z.string() }).parse(orderRes.body);

      const payRes = await postAuth(
        `/api/v1/orders/${orderId}/pay`,
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(payRes.status).toBe(201);
      const { providerRef, amount } = z
        .object({ providerRef: z.string(), amount: z.number().int() })
        .parse(payRes.body);
      mockPaymentHook.setPaid(providerRef);

      const eventObj = {
        event_id: `evt-parallel-${orderId}`,
        event_type: 'payment.paid',
        order_id: orderId,
        amount,
        provider_ref: providerRef,
        status: 'PAID',
      };
      const [w1, w2] = await Promise.all([postWebhook(eventObj), postWebhook(eventObj)]);
      expect([w1.status, w2.status]).toEqual([200, 200]);

      const WebhookBodySchema = z.object({
        received: z.boolean(),
        paid: z.boolean().optional(),
        duplicate: z.boolean().optional(),
      });
      const bodies = [WebhookBodySchema.parse(w1.body), WebhookBodySchema.parse(w2.body)];
      expect(bodies.filter((b) => b.paid === true)).toHaveLength(1);
      expect(bodies.filter((b) => b.duplicate === true)).toHaveLength(1);

      const invCount = await db.invoice.count({ where: { orderId } });
      expect(invCount).toBe(1);
    });

    it('late webhook setelah order CANCELLED tidak mengubah order/payment/orderDay dan membalas 200', async () => {
      const orderRes = await postAuth(
        '/api/v1/orders',
        { weeklyPackageId: testState.packageId, days: [{ dayOfWeek: 4, mealSlot: 'LUNCH' }] },
        testState.userAAccessToken,
      );
      expect(orderRes.status).toBe(201);
      const { id: orderId } = z.object({ id: z.string() }).parse(orderRes.body);

      const payRes = await postAuth(
        `/api/v1/orders/${orderId}/pay`,
        { method: 'QRIS' },
        testState.userAAccessToken,
      );
      expect(payRes.status).toBe(201);
      const { providerRef, amount } = z
        .object({ providerRef: z.string(), amount: z.number().int() })
        .parse(payRes.body);

      const cancelRes = await postAuth(
        `/api/v1/orders/${orderId}/cancel`,
        {},
        testState.userAAccessToken,
      );
      expect(cancelRes.status).toBe(200);

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        mockPaymentHook.setPaid(providerRef);
        const whRes = await postWebhook({
          event_id: `evt-late-${orderId}`,
          event_type: 'payment.paid',
          order_id: orderId,
          amount,
          provider_ref: providerRef,
          status: 'PAID',
        });
        expect(whRes.status).toBe(200);
        expect(warnSpy).toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }

      const afterOrder = await db.order.findUnique({
        where: { id: orderId },
        include: { payment: true, orderDays: true, invoice: true },
      });
      expect(afterOrder?.status).toBe('CANCELLED');
      expect(afterOrder?.payment?.status).toBe('EXPIRED');
      expect(afterOrder?.orderDays[0]?.status).toBe('CANCELLED');
      expect(afterOrder?.invoice).toBeNull();
    });
  });
});
