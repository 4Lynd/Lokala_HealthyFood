import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../apps/api/src/lib/db';
import { mockPaymentHook } from '../../apps/api/src/lib/payment-providers/mock-payment-provider';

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
    // Terminate any hung session-level advisory lock connection owned by current_user from Test 7
    try {
      await db.$executeRawUnsafe(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND usename = current_user AND wait_event_type = 'Lock'`,
      );
    } catch {
      // Ignore if none
    }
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

  it('3. Race condition createPayment: dua POST /orders/:id/pay bersamaan memicu 500 P2002 (bukan 409)', async () => {
    const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);

    const [r1, r2] = await Promise.all([
      request('POST', `/api/v1/orders/${order.id}/pay`, { method: 'QRIS' }, authHeader(state.userAToken)),
      request('POST', `/api/v1/orders/${order.id}/pay`, { method: 'QRIS' }, authHeader(state.userAToken)),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    // Membuktikan bug: salah satu berhasil (201), yang lain gagal dengan 500 INTERNAL_ERROR karena P2002 tidak ditangani
    expect(statuses).toEqual([201, 500]);
  });

  it('4. Invoice download: token dengan panjang berbeda memicu 500 RangeError pada timingSafeEqual', async () => {
    const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(state.userAToken),
    );
    const { providerRef } = payRes.body as { providerRef: string };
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
      authHeader(state.userAToken),
    );
    expect(invRes.status).toBe(200);
    const invoiceId = (invRes.body as { id: string }).id;

    // Kirim token pendek -> timingSafeEqual melempar RangeError -> 500 alih-alih 401
    const dlRes = await request(
      'GET',
      `/api/v1/invoices/${invoiceId}/download?token=short&exp=9999999999999`,
    );
    expect(dlRes.status).toBe(500);
  });

  it('5. Late webhook setelah order dibatalkan (CANCELLED/EXPIRED) tetap menandai order PAID sementara OrderDay CANCELLED', async () => {
    const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(state.userAToken),
    );
    expect(payRes.status).toBe(201);
    const { providerRef } = payRes.body as { providerRef: string };

    // User membatalkan order sebelum bayar -> Order=CANCELLED, OrderDay=CANCELLED, Payment=EXPIRED
    const cancelRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/cancel`,
      {},
      authHeader(state.userAToken),
    );
    expect(cancelRes.status).toBe(200);

    // Simulasi webhook telat datang dengan status PAID dari gateway
    mockPaymentHook.setPaid(providerRef);
    const payload = JSON.stringify({
      event_id: `${PREFIX}evt-late-${order.id}`,
      event_type: 'payment.paid',
      order_id: order.id,
      amount: order.totalAmount,
      status: 'PAID',
      provider_ref: providerRef,
    });
    const whRes = await request('POST', '/api/v1/webhooks/payment', payload, {
      'x-signature': webhookSignature(payload),
    });

    // Membuktikan bug: markPaidAndIssueInvoice tidak memeriksa payment.status === 'PENDING'
    expect(whRes.status).toBe(200);
    const updatedOrder = await db.order.findUnique({
      where: { id: order.id },
      include: { orderDays: true, payment: true },
    });
    expect(updatedOrder?.status).toBe('PAID');
    expect(updatedOrder?.payment?.status).toBe('PAID');
    expect(updatedOrder?.orderDays[0]?.status).toBe('CANCELLED');
  });

  it('6. Race condition refund: APPROVE dan REJECT bersamaan (TOCTOU) keduanya mengembalikan 200 dan status saling menimpa', async () => {
    const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);
    const payRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/pay`,
      { method: 'QRIS' },
      authHeader(state.userAToken),
    );
    const { providerRef } = payRes.body as { providerRef: string };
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

    const day1Id = order.orderDays[0]!.id;
    const cancelRes = await request(
      'POST',
      `/api/v1/orders/${order.id}/days/${day1Id}/cancel`,
      { reason: 'Uji race condition refund' },
      authHeader(state.userAToken),
    );
    expect(cancelRes.status).toBe(201);
    const refundId = (cancelRes.body as { id: string }).id;

    // Dua aksi admin bersamaan pada refundId yang sama: APPROVE dan REJECT
    const [approveRes, rejectRes] = await Promise.all([
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId, action: 'APPROVE', adminNote: 'Setujui' },
        authHeader(state.adminToken),
      ),
      request(
        'PATCH',
        '/api/v1/admin/refunds',
        { refundId, action: 'REJECT', rejectionReason: 'Tolak bersamaan' },
        authHeader(state.adminToken),
      ),
    ]);

    // Membuktikan bug TOCTOU: refund dibaca sebelum transaksi, sehingga kedua aksi sama-sama lolos cek status REQUESTED!
    expect(approveRes.status).toBe(200);
    expect(rejectRes.status).toBe(200);
  });

  it(
    '7. Race condition webhook replay + session advisory lock leak: dua webhook identik bersamaan menyebabkan satu 200 dan satu menggantung (>2 detik)',
    async () => {
      const order = await createOrderForUser(state.userAToken!, state.singleMenuId!);
      const payRes = await request(
        'POST',
        `/api/v1/orders/${order.id}/pay`,
        { method: 'QRIS' },
        authHeader(state.userAToken),
      );
      expect(payRes.status).toBe(201);
      const { providerRef } = payRes.body as { providerRef: string };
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
        new Promise<{ kind: 'hung' }>((resolve) => setTimeout(() => resolve({ kind: 'hung' }), 2000)),
      ]);

      // Membuktikan bug: pg_advisory_lock (session-level) di generateInvoiceNo menyebabkan koneksi kedua menggantung >2 detik
      // (atau gagal 500 P2002 jika keduanya lolos sebelum lock).
      if (raceResult.kind === 'done') {
        const statuses = raceResult.res.map((r) => r.status).sort((a, b) => a - b);
        expect(statuses).toEqual([200, 500]);
      } else {
        expect(raceResult.kind).toBe('hung');
      }
    },
    10_000,
  );
});
