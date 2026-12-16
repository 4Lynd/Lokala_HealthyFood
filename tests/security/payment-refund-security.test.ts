import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../apps/api/src/lib/db';
import { expireOverduePayments } from '../../apps/api/src/lib/payment-service';
import { mockPaymentHook } from '../../apps/api/src/lib/payment-providers/mock-payment-provider';

function requireString(val: unknown, label = 'value'): string {
  if (typeof val !== 'string' || val.length === 0) {
    throw new Error(`Expected non-empty string for ${label}`);
  }
  return val;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function getStringField(obj: unknown, key: string): string {
  if (!isRecord(obj)) {
    throw new Error(`Expected object with field ${key}`);
  }
  return requireString(obj[key], key);
}

function getErrorCode(body: unknown): string {
  if (!isRecord(body) || !isRecord(body.error)) {
    throw new Error('Expected error response body');
  }
  return requireString(body.error.code, 'error.code');
}

let app: { fetch: (request: Request) => Response | Promise<Response> };

const PREFIX = 'sec-qa-';
const USER_A_EMAIL = `${PREFIX}user-a@example.com`;
const USER_B_EMAIL = `${PREFIX}user-b@example.com`;
const ADMIN_EMAIL = `${PREFIX}admin@example.com`;
const TEST_PASSWORD = 'TestPassword123!';
const WEBHOOK_SECRET = 'sec-qa-webhook-secret';

const state: {
  userAId?: string;
  userBId?: string;
  adminId?: string;
  userAToken?: string;
  userBToken?: string;
  adminToken?: string;
  singleMenuId?: string;
  orderIds: string[];
} = { orderIds: [] };

async function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown }> {
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
  };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  const contentType = res.headers.get('content-type') ?? '';
  const parsed = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body: parsed };
}

function authHeader(token?: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function webhookSignature(rawBody: string): string {
  return createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
}

function futureOrderDate(): string {
  // Pick a Monday at least 7 days in the future (WIB/UTC safe, never Sunday)
  const now = new Date();
  const daysUntilNextMonday = ((8 - now.getUTCDay()) % 7) || 7;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilNextMonday + 7),
  );
  return monday.toISOString().slice(0, 10);
}

async function createOrderForUser(token: string, singleMenuId: string) {
  const res = await request(
    'POST',
    '/api/v1/orders',
    {
      singleMenuId,
      orderDate: futureOrderDate(),
      mealSlot: 'LUNCH',
      quantity: 1,
    },
    authHeader(token),
  );
  expect(res.status).toBe(201);
  const order = res.body as { id: string; totalAmount: number; orderDays: Array<{ id: string }> };
  state.orderIds.push(order.id);
  return order;
}

describe('Security QA: IDOR, Webhook Forgery/Replay, and Payment/Refund Race Conditions', () => {
  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'sec-qa-access-secret-min-32-chars-long';
    process.env.JWT_REFRESH_SECRET = 'sec-qa-refresh-secret-min-32-chars-long';
    process.env.PAYMENT_PROVIDER = 'mock';
    process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.INVOICE_SIGNED_URL_SECRET = 'sec-qa-invoice-secret';

    const mod = await import('../../apps/api/src/index');
    app = mod.app;

    // Clean up any leftover data from previous runs
    await db.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL] } },
    });

    // Register User A & User B
    const regA = await request('POST', '/api/v1/register', {
      email: USER_A_EMAIL,
      password: TEST_PASSWORD,
    });
    expect(regA.status).toBe(201);
    const bodyA = regA.body as { accessToken: string; user: { id: string } };
    state.userAToken = bodyA.accessToken;
    state.userAId = bodyA.user.id;

    const regB = await request('POST', '/api/v1/register', {
      email: USER_B_EMAIL,
      password: TEST_PASSWORD,
    });
    expect(regB.status).toBe(201);
    const bodyB = regB.body as { accessToken: string; user: { id: string } };
    state.userBToken = bodyB.accessToken;
    state.userBId = bodyB.user.id;

    // Create Admin directly via Prisma + login
    const { hashPassword } = await import('../../apps/api/src/lib/auth');
    const admin = await db.user.create({
      data: {
        email: ADMIN_EMAIL,
        passwordHash: await hashPassword(TEST_PASSWORD),
        role: 'ADMIN',
        isActive: true,
      },
    });
    state.adminId = admin.id;
    const loginAdmin = await request('POST', '/api/v1/login', {
      email: ADMIN_EMAIL,
      password: TEST_PASSWORD,
    });
    expect(loginAdmin.status).toBe(200);
    state.adminToken = (loginAdmin.body as { accessToken: string }).accessToken;

    // Ensure depot setting exists for delivery quote
    await db.setting.upsert({
      where: { key: 'depot' },
      update: {},
      create: {
        key: 'depot',
        value: { latitude: -7.5755, longitude: 110.8243 },
        description: 'Depot Surakarta',
      },
    });

    // Set address for User A
    const addrA = await request(
      'PUT',
      '/api/v1/me/address',
      {
        label: 'Rumah A',
        street: 'Jl. Slamet Riyadi No. 1',
        city: 'Surakarta',
        postalCode: '57111',
        latitude: -7.5755,
        longitude: 110.8243,
      },
      authHeader(state.userAToken),
    );
    expect(addrA.status).toBe(200);

    // Create published SingleMenu
    const menu = await db.singleMenu.create({
      data: {
        name: `${PREFIX}Menu Uji Keamanan`,
        price: 50000,
        isPublished: true,
      },
    });
    state.singleMenuId = menu.id;
  });

  afterAll(async () => {
    mockPaymentHook.clear();
    if (state.orderIds.length > 0) {
      await db.refundItem.deleteMany({
        where: { refund: { orderDay: { orderId: { in: state.orderIds } } } },
      });
      await db.refund.deleteMany({
        where: { orderDay: { orderId: { in: state.orderIds } } },
      });
      await db.paymentEvent.deleteMany({
        where: { payment: { orderId: { in: state.orderIds } } },
      });
      await db.invoice.deleteMany({ where: { orderId: { in: state.orderIds } } });
      await db.payment.deleteMany({ where: { orderId: { in: state.orderIds } } });
      await db.orderDay.deleteMany({ where: { orderId: { in: state.orderIds } } });
      await db.order.deleteMany({ where: { id: { in: state.orderIds } } });
    }
    if (state.singleMenuId) {
      await db.singleMenu.deleteMany({ where: { id: state.singleMenuId } });
    }
    await db.user.deleteMany({
      where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL] } },
    });
    await db.$disconnect();
  });

  it('1. IDOR: User B tidak dapat mengakses atau memodifikasi order milik User A', async () => {
    const orderA = await createOrderForUser(state.userAToken!, state.singleMenuId!);
    const dayId = orderA.orderDays[0]!.id;

    const getOrder = await request('GET', `/api/v1/orders/${orderA.id}`, undefined, authHeader(state.userBToken));
    expect(getOrder.status).toBe(404);

    const putNote = await request(
      'PUT',
      `/api/v1/orders/${orderA.id}/days/${dayId}/note`,
      { note: 'IDOR attempt' },
      authHeader(state.userBToken),
    );
    expect(putNote.status).toBe(404);

    const postPay = await request(
      'POST',
      `/api/v1/orders/${orderA.id}/pay`,
      { method: 'QRIS' },
      authHeader(state.userBToken),
    );
    expect(postPay.status).toBe(404);

    const getInvoice = await request(
      'GET',
      `/api/v1/orders/${orderA.id}/invoice`,
      undefined,
      authHeader(state.userBToken),
    );
    expect(getInvoice.status).toBe(404);

    const cancelDay = await request(
      'POST',
      `/api/v1/orders/${orderA.id}/days/${dayId}/cancel`,
      { reason: 'IDOR cancel' },
      authHeader(state.userBToken),
    );
    expect(cancelDay.status).toBe(404);

    const cancelOrder = await request(
      'POST',
      `/api/v1/orders/${orderA.id}/cancel`,
      {},
      authHeader(state.userBToken),
    );
    expect(cancelOrder.status).toBe(404);
  });

  it('2. Webhook palsu (tanpa signature, signature salah, nominal dimanipulasi) ditolak', async () => {
    const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(state.userAToken),
    );
    expect(payRes.status).toBe(201);
    const { providerRef } = payRes.body as { providerRef: string };

    const payload = JSON.stringify({
      event_id: `${PREFIX}evt-forged-1`,
      event_type: 'payment.paid',
      order_id: order.id,
      amount: order.totalAmount,
      status: 'PAID',
      provider_ref: providerRef,
    });

    // Tanpa header signature
    const noSig = await request('POST', '/api/v1/webhooks/payment', payload);
    expect(noSig.status).toBe(401);

    // Signature salah
    const badSig = await request('POST', '/api/v1/webhooks/payment', payload, {
      'x-signature': '0'.repeat(64),
    });
    expect(badSig.status).toBe(401);

    // Signature valid, tapi nominal dimanipulasi (lebih kecil)
    const tamperedPayload = JSON.stringify({
      event_id: `${PREFIX}evt-tampered-1`,
      event_type: 'payment.paid',
      order_id: order.id,
      amount: 100,
      status: 'PAID',
      provider_ref: providerRef,
    });
    const tampered = await request('POST', '/api/v1/webhooks/payment', tamperedPayload, {
      'x-signature': webhookSignature(tamperedPayload),
    });
    expect(tampered.status).toBe(400);

    const checkOrder = await db.order.findUnique({ where: { id: order.id } });
    expect(checkOrder?.status).toBe('PENDING_PAYMENT');
  });

  it('3. Race condition createPayment: pemanggilan POST /orders/:id/pay bersamaan menghasilkan satu 201 dan sisanya 409 PAYMENT_ALREADY_EXISTS', async () => {
    const userToken = requireString(state.userAToken, 'userAToken');
    const menuId = requireString(state.singleMenuId, 'singleMenuId');
    const order = await createOrderForUser(userToken, menuId);

    const responses = await Promise.all([
      request('POST', `/api/v1/orders/${order.id}/pay`, { method: 'QRIS' }, authHeader(userToken)),
      request('POST', `/api/v1/orders/${order.id}/pay`, { method: 'QRIS' }, authHeader(userToken)),
      request('POST', `/api/v1/orders/${order.id}/pay`, { method: 'QRIS' }, authHeader(userToken)),
    ]);

    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409]);

    for (const r of responses.filter((item) => item.status === 409)) {
      expect(getErrorCode(r.body)).toBe('PAYMENT_ALREADY_EXISTS');
    }

    const paymentCount = await db.payment.count({ where: { orderId: order.id } });
    expect(paymentCount).toBe(1);
  });

  it('4. Invoice download: token dengan panjang salah mengembalikan 401 UNAUTHORIZED (bukan 500)', async () => {
    const userToken = requireString(state.userAToken, 'userAToken');
    const menuId = requireString(state.singleMenuId, 'singleMenuId');
    const order = await createOrderForUser(userToken, menuId);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(userToken),
    );
    const providerRef = getStringField(payRes.body, 'providerRef');
    mockPaymentHook.setPaid(providerRef);

    const whPayload = JSON.stringify({
      event_id: `${PREFIX}evt-inv-${order.id}`,
      event_type: 'payment.paid',
      order_id: order.id,
      amount: order.totalAmount,
      status: 'PAID',
      provider_ref: providerRef,
    });
    const whRes = await request('POST', '/api/v1/webhooks/payment', whPayload, {
      'x-signature': webhookSignature(whPayload),
    });
    expect(whRes.status).toBe(200);

    const invRes = await request(
      'GET',
      `/api/v1/orders/${order.id}/invoice`,
      undefined,
      authHeader(userToken),
    );
    expect(invRes.status).toBe(200);
    const invoiceId = getStringField(invRes.body, 'id');

    const shortRes = await request(
      'GET',
      `/api/v1/invoices/${invoiceId}/download?token=short&exp=9999999999999`,
    );
    expect(shortRes.status).toBe(401);

    const longRes = await request(
      'GET',
      `/api/v1/invoices/${invoiceId}/download?token=${'a'.repeat(128)}&exp=9999999999999`,
    );
    expect(longRes.status).toBe(401);
  });

  it('5. Late webhook setelah order CANCELLED atau EXPIRED tidak mengubah status ke PAID, mencatat anomali tanpa data sensitif, dan membalas 200', async () => {
    const userToken = requireString(state.userAToken, 'userAToken');
    const menuId = requireString(state.singleMenuId, 'singleMenuId');

    // Skenario A: Order dibatalkan user (CANCELLED)
    const cancelledOrder = await createOrderForUser(userToken, menuId);
    const payResA = await request(
      'POST',
      `/api/v1/orders/${cancelledOrder.id}/pay`,
      { method: 'QRIS' },
      authHeader(userToken),
    );
    expect(payResA.status).toBe(201);
    const providerRefA = getStringField(payResA.body, 'providerRef');

    const cancelRes = await request(
      'POST',
      `/api/v1/orders/${cancelledOrder.id}/cancel`,
      {},
      authHeader(userToken),
    );
    expect(cancelRes.status).toBe(200);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockPaymentHook.setPaid(providerRefA);
      const payloadA = JSON.stringify({
        event_id: `${PREFIX}evt-late-cancel-${cancelledOrder.id}`,
        event_type: 'payment.paid',
        order_id: cancelledOrder.id,
        amount: cancelledOrder.totalAmount,
        status: 'PAID',
        provider_ref: providerRefA,
      });
      const sigA = webhookSignature(payloadA);
      const whResA = await request('POST', '/api/v1/webhooks/payment', payloadA, {
        'x-signature': sigA,
      });

      expect(whResA.status).toBe(200);
      expect(isRecord(whResA.body) && whResA.body.received === true).toBe(true);
      expect(isRecord(whResA.body) && whResA.body.anomaly === true).toBe(true);

      const afterCancel = await db.order.findUnique({
        where: { id: cancelledOrder.id },
        include: { orderDays: true, payment: true, invoice: true },
      });
      expect(afterCancel?.status).toBe('CANCELLED');
      expect(afterCancel?.payment?.status).toBe('EXPIRED');
      expect(afterCancel?.orderDays[0]?.status).toBe('CANCELLED');
      expect(afterCancel?.invoice).toBeNull();

      // Skenario B: Order kedaluwarsa (EXPIRED)
      const expiredOrder = await createOrderForUser(userToken, menuId);
      const payResB = await request(
        'POST',
        `/api/v1/orders/${expiredOrder.id}/pay`,
        { method: 'QRIS' },
        authHeader(userToken),
      );
      expect(payResB.status).toBe(201);
      const paymentIdB = getStringField(payResB.body, 'paymentId');
      const providerRefB = getStringField(payResB.body, 'providerRef');

      await db.payment.update({
        where: { id: paymentIdB },
        data: { expiredAt: new Date(Date.now() - 60_000) },
      });
      await expireOverduePayments();

      mockPaymentHook.setPaid(providerRefB);
      const payloadB = JSON.stringify({
        event_id: `${PREFIX}evt-late-exp-${expiredOrder.id}`,
        event_type: 'payment.paid',
        order_id: expiredOrder.id,
        amount: expiredOrder.totalAmount,
        status: 'PAID',
        provider_ref: providerRefB,
      });
      const sigB = webhookSignature(payloadB);
      const whResB = await request('POST', '/api/v1/webhooks/payment', payloadB, {
        'x-signature': sigB,
      });

      expect(whResB.status).toBe(200);
      const afterExpire = await db.order.findUnique({
        where: { id: expiredOrder.id },
        include: { orderDays: true, payment: true, invoice: true },
      });
      expect(afterExpire?.status).toBe('EXPIRED');
      expect(afterExpire?.payment?.status).toBe('EXPIRED');
      expect(afterExpire?.orderDays[0]?.status).toBe('CANCELLED');
      expect(afterExpire?.invoice).toBeNull();

      expect(warnSpy).toHaveBeenCalled();
      const loggedText = warnSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(loggedText).toContain('PAYMENT_LATE_WEBHOOK_ANOMALY');
      expect(loggedText).not.toContain(USER_A_EMAIL);
      expect(loggedText).not.toContain(sigA);
      expect(loggedText).not.toContain(sigB);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('6. Race condition refund: aksi admin konkuren pada refundId yang sama menghasilkan satu 200 dan sisanya 409 CONFLICT', async () => {
    const userToken = requireString(state.userAToken, 'userAToken');
    const adminToken = requireString(state.adminToken, 'adminToken');
    const menuId = requireString(state.singleMenuId, 'singleMenuId');

    // 6a: APPROVE vs REJECT bersamaan pada status REQUESTED
    const order = await createOrderForUser(userToken, menuId);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(userToken),
    );
    const providerRef = getStringField(payRes.body, 'providerRef');
    mockPaymentHook.setPaid(providerRef);

    const whPayload = JSON.stringify({
      event_id: `${PREFIX}evt-refund-race-${order.id}`,
      event_type: 'payment.paid',
      order_id: order.id,
      amount: order.totalAmount,
      status: 'PAID',
      provider_ref: providerRef,
    });
    const whRes = await request('POST', '/api/v1/webhooks/payment', whPayload, {
      'x-signature': webhookSignature(whPayload),
    });
    expect(whRes.status).toBe(200);

    const firstDayId = getStringField(order.orderDays[0], 'id');
    const cancelRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/days/${firstDayId}/cancel`,
      { reason: 'Uji race condition refund' },
      authHeader(userToken),
    );
    expect(cancelRes.status).toBe(201);
    const refundId = getStringField(cancelRes.body, 'id');

    const [approveRes, rejectRes] = await Promise.all([
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId, action: 'APPROVE', adminNote: 'Setujui' },
        authHeader(adminToken),
      ),
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId, action: 'REJECT', rejectionReason: 'Tolak bersamaan' },
        authHeader(adminToken),
      ),
    ]);

    const raceStatuses = [approveRes.status, rejectRes.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([200, 409]);

    const afterRefund = await db.refund.findUnique({
      where: { id: refundId },
      include: { orderDay: true },
    });
    if (approveRes.status === 200) {
      expect(afterRefund?.status).toBe('APPROVED');
      expect(afterRefund?.orderDay.status).toBe('CANCELLED');
    } else {
      expect(afterRefund?.status).toBe('REJECTED');
      expect(afterRefund?.orderDay.status).toBe('SCHEDULED');
    }

    // 6b: Dua PROCESS bersamaan pada status APPROVED hanya menerbitkan satu RFD
    const order2 = await createOrderForUser(userToken, menuId);
    const payRes2 = await request(
      'POST',
      `/api/v1/orders/${order2.id}/pay`,
      { method: 'QRIS' },
      authHeader(userToken),
    );
    const providerRef2 = getStringField(payRes2.body, 'providerRef');
    mockPaymentHook.setPaid(providerRef2);

    const whPayload2 = JSON.stringify({
      event_id: `${PREFIX}evt-refund-proc-race-${order2.id}`,
      event_type: 'payment.paid',
      order_id: order2.id,
      amount: order2.totalAmount,
      status: 'PAID',
      provider_ref: providerRef2,
    });
    const whRes2 = await request('POST', '/api/v1/webhooks/payment', whPayload2, {
      'x-signature': webhookSignature(whPayload2),
    });
    expect(whRes2.status).toBe(200);

    const secondOrderDayId = getStringField(order2.orderDays[0], 'id');
    const cancelRes2 = await request(
      'POST',
      `/api/v1/orders/${order2.id}/days/${secondOrderDayId}/cancel`,
      { reason: 'Uji race PROCESS' },
      authHeader(userToken),
    );
    expect(cancelRes2.status).toBe(201);
    const refundId2 = getStringField(cancelRes2.body, 'id');

    const approve2 = await request(
      'PATCH',
      '/api/v1/admin/refunds',
      { refundId: refundId2, action: 'APPROVE' },
      authHeader(adminToken),
    );
    expect(approve2.status).toBe(200);

    const [proc1, proc2] = await Promise.all([
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId: refundId2, action: 'PROCESS', referenceNumber: 'REF-RACE-1' },
        authHeader(adminToken),
      ),
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId: refundId2, action: 'PROCESS', referenceNumber: 'REF-RACE-2' },
        authHeader(adminToken),
      ),
    ]);
    expect([proc1.status, proc2.status].sort((a, b) => a - b)).toEqual([200, 409]);
  });

  it(
    '7. Race condition webhook replay: dua webhook identik bersamaan selesai cepat [200, 200] (satu paid, satu duplicate) tanpa deadlock',
    async () => {
      const userToken = requireString(state.userAToken, 'userAToken');
      const menuId = requireString(state.singleMenuId, 'singleMenuId');
      const order = await createOrderForUser(userToken, menuId);
      const payRes = await request(
        'POST',
        `/api/v1/orders/${order.id}/pay`,
        { method: 'QRIS' },
        authHeader(userToken),
      );
      expect(payRes.status).toBe(201);
      const providerRef = getStringField(payRes.body, 'providerRef');
      mockPaymentHook.setPaid(providerRef);

      const payload = JSON.stringify({
        event_id: `${PREFIX}evt-race-${order.id}`,
        event_type: 'payment.paid',
        order_id: order.id,
        amount: order.totalAmount,
        status: 'PAID',
        provider_ref: providerRef,
      });
      const sig = webhookSignature(payload);

      const raceResult = await Promise.race([
        Promise.all([
          request('POST', '/api/v1/webhooks/payment', payload, { 'x-signature': sig }),
          request('POST', '/api/v1/webhooks/payment', payload, { 'x-signature': sig }),
        ]).then((res) => ({ kind: 'done' as const, res })),
        new Promise<{ kind: 'hung' }>((resolve) =>
          setTimeout(() => resolve({ kind: 'hung' }), 5000),
        ),
      ]);

      expect(raceResult.kind).toBe('done');
      if (raceResult.kind === 'done') {
        const statuses = raceResult.res.map((r) => r.status);
        expect(statuses).toEqual([200, 200]);

        const paidCount = raceResult.res.filter(
          (r) => isRecord(r.body) && r.body.paid === true,
        ).length;
        const dupCount = raceResult.res.filter(
          (r) => isRecord(r.body) && r.body.duplicate === true,
        ).length;
        expect(paidCount).toBe(1);
        expect(dupCount).toBe(1);
      }

      const invoiceCount = await db.invoice.count({ where: { orderId: order.id } });
      expect(invoiceCount).toBe(1);
    },
    10_000,
  );
});
