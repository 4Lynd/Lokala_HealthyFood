import { createHmac } from 'node:crypto';
import { db } from '../../apps/api/src/lib/db';
import { hashPassword } from '../../apps/api/src/lib/auth';
import { mockPaymentHook } from '../../apps/api/src/lib/payment-providers/mock-payment-provider';

export { db };
export type RoleName = 'USER' | 'ADMIN' | 'CHEF' | 'COURIER';

export const TEST_PASSWORD = 'TestPassword123!';
export const WEBHOOK_SECRET = 'fqa-webhook-secret-key';

let rateLimitCounter = 0;

export function setupTestEnv(): void {
  process.env.JWT_ACCESS_SECRET = 'fqa-access-secret-min-32-chars-long-123';
  process.env.JWT_REFRESH_SECRET = 'fqa-refresh-secret-min-32-chars-long-123';
  process.env.PAYMENT_PROVIDER = 'mock';
  process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.INVOICE_SIGNED_URL_SECRET = 'fqa-invoice-signed-url-secret-123';
  process.env.ROUTES_PROVIDER = 'mock';
}

export type AppFetch = { fetch: (request: Request) => Response | Promise<Response> };

export async function apiRequest(
  app: AppFetch,
  method: string,
  path: string,
  options: {
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<{ status: number; body: unknown; headers: Headers; raw: Response }> {
  rateLimitCounter += 1;
  const headers: Record<string, string> = {
    'x-rate-limit-key': `fqa-${rateLimitCounter}`,
    ...options.headers,
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const init: RequestInit = { method, headers };
  if (options.body instanceof FormData) {
    init.body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  const contentType = res.headers.get('content-type') ?? '';
  let body: unknown = null;
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else if (contentType.includes('text/')) {
    body = await res.text();
  }
  return { status: res.status, body, headers: res.headers, raw: res };
}

export async function createUserWithRole(
  email: string,
  role: RoleName,
  name = 'QA User',
): Promise<{ id: string; email: string; role: RoleName }> {
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const user = await db.user.create({
    data: {
      email,
      passwordHash,
      role,
      name,
      isActive: true,
      phone: '081234567890',
    },
    select: { id: true, email: true, role: true },
  });
  return user;
}

export async function loginAs(app: AppFetch, email: string, password = TEST_PASSWORD): Promise<string> {
  const res = await apiRequest(app, 'POST', '/api/v1/login', {
    body: { email, password },
  });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: status ${res.status} ${JSON.stringify(res.body)}`);
  }
  return (res.body as { accessToken: string }).accessToken;
}

export function signWebhook(rawBody: string): string {
  return createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
}

export async function triggerMockWebhookPaid(
  app: AppFetch,
  params: {
    eventId: string;
    orderId: string;
    providerRef: string;
    amount: number;
  },
): Promise<{ status: number; body: unknown }> {
  mockPaymentHook.setPaid(params.providerRef);
  const rawBody = JSON.stringify({
    event_id: params.eventId,
    event_type: 'payment.paid',
    order_id: params.orderId,
    provider_ref: params.providerRef,
    status: 'PAID',
    amount: params.amount,
  });
  return apiRequest(app, 'POST', '/api/v1/webhooks/payment', {
    body: rawBody,
    headers: { 'x-signature': signWebhook(rawBody) },
  });
}

export function makeValidJpegFile(name = 'proof.jpg'): File {
  // Minimal valid JPEG magic bytes (FF D8 FF E0)
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  return new File([bytes], name, { type: 'image/jpeg' });
}

export async function cleanupUsersByEmails(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  const users = await db.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  if (userIds.length > 0) {
    await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    await db.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await db.address.deleteMany({ where: { userId: { in: userIds } } });
    // Trips & stops
    const trips = await db.trip.findMany({ where: { courierId: { in: userIds } }, select: { id: true } });
    const tripIds = trips.map((t) => t.id);
    if (tripIds.length > 0) {
      await db.routeOption.deleteMany({ where: { tripId: { in: tripIds } } });
      await db.tripStop.deleteMany({ where: { tripId: { in: tripIds } } });
      await db.trip.deleteMany({ where: { id: { in: tripIds } } });
    }
    // Orders & related
    const orders = await db.order.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
    const orderIds = orders.map((o) => o.id);
    if (orderIds.length > 0) {
      await db.courierAssignment.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.tripStop.deleteMany({ where: { orderDay: { orderId: { in: orderIds } } } });
      const refunds = await db.refund.findMany({ where: { orderDay: { orderId: { in: orderIds } } }, select: { id: true } });
      const refundIds = refunds.map((r) => r.id);
      if (refundIds.length > 0) {
        await db.refundItem.deleteMany({ where: { refundId: { in: refundIds } } });
        await db.refund.deleteMany({ where: { id: { in: refundIds } } });
      }
      await db.invoice.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.paymentEvent.deleteMany({ where: { payment: { orderId: { in: orderIds } } } });
      await db.payment.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.statusLog.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { entityId: { in: orderIds } }] } });
      await db.orderNote.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.orderDay.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }
}
