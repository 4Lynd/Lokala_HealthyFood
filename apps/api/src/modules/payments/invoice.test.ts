import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unlinkSync, existsSync } from 'node:fs';
import { PrismaClient } from '@lokala/db';
import { generateInvoicePdf, makeSignedUrl } from './invoice';
import { InvoiceDetailResponseSchema } from './invoice.route';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };
let signAccessToken: (user: {
  id: string;
  email: string;
  role: string;
}) => Promise<{ token: string; expiresIn: number }>;

const OWNER_EMAIL = 'invoice-fresh-owner@example.com';
const OTHER_EMAIL = 'invoice-fresh-other@example.com';
const TEST_PASSWORD = 'TestPassword123!';

const createdOrderIds: string[] = [];
const createdPdfPaths: string[] = [];

async function cleanup(): Promise<void> {
  for (const pdfPath of createdPdfPaths) {
    if (existsSync(pdfPath)) {
      unlinkSync(pdfPath);
    }
  }
  if (createdOrderIds.length > 0) {
    await db.invoice.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.orderDay.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  }
  await db.weeklyPackage.deleteMany({
    where: { name: 'invoice-fresh-test-pkg' },
  });
  for (const email of [OWNER_EMAIL, OTHER_EMAIL]) {
    await db.refreshToken.deleteMany({ where: { user: { email } } });
    await db.user.deleteMany({ where: { email } });
  }
}

describe('GET /orders/:id/invoice (signed URL segar & tanpa pdfPath)', () => {
  let ownerId = '';
  let otherId = '';
  let paidOrderId = '';
  let pendingOrderId = '';
  let staleSignedUrl = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';

    const mod = await import('../../index');
    app = mod.app;
    const authLib = await import('../../lib/auth');
    signAccessToken = authLib.signAccessToken;

    await cleanup();

    const passwordHash = await authLib.hashPassword(TEST_PASSWORD);
    const owner = await db.user.create({
      data: { email: OWNER_EMAIL, passwordHash, role: 'USER' },
      select: { id: true },
    });
    const other = await db.user.create({
      data: { email: OTHER_EMAIL, passwordHash, role: 'USER' },
      select: { id: true },
    });
    ownerId = owner.id;
    otherId = other.id;

    const now = new Date();
    const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const pkg = await db.weeklyPackage.create({
      data: {
        name: 'invoice-fresh-test-pkg',
        price: 55000,
        isPublished: true,
        weekStart: now,
        weekEnd,
        deliveryDays: 6,
      },
    });

    const paidOrder = await db.order.create({
      data: {
        userId: ownerId,
        weeklyPackageId: pkg.id,
        status: 'PAID',
        totalAmount: 55000,
        deliveryFee: 0,
        weekStart: now,
        weekEnd,
      },
    });
    paidOrderId = paidOrder.id;
    createdOrderIds.push(paidOrder.id);

    await db.payment.create({
      data: {
        orderId: paidOrder.id,
        method: 'QRIS',
        status: 'PAID',
        amount: 55000,
        providerRef: `inv-fresh-ref-${Date.now()}`,
        paidAt: now,
      },
    });

    const invoice = await db.invoice.create({
      data: {
        orderId: paidOrder.id,
        invoiceNo: `INV/2026/12/FRESH-${Date.now()}`,
        amount: 55000,
        issuedAt: now,
      },
    });

    const { pdfPath } = await generateInvoicePdf({
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      issuedAt: now,
      orderId: paidOrder.id,
      method: 'QRIS',
      amount: 55000,
      paidAt: now,
      customerName: OWNER_EMAIL,
      customerAddress: 'Jl. Slamet Riyadi, Surakarta',
      items: [{ label: 'Hari 1 LUNCH x 1', amount: 55000 }],
    });
    createdPdfPaths.push(pdfPath);

    staleSignedUrl = makeSignedUrl(invoice.id).url;
    await db.invoice.update({
      where: { id: invoice.id },
      data: { pdfPath, signedUrl: staleSignedUrl },
    });

    const pendingOrder = await db.order.create({
      data: {
        userId: ownerId,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 55000,
        deliveryFee: 0,
        weekStart: now,
        weekEnd,
      },
    });
    pendingOrderId = pendingOrder.id;
    createdOrderIds.push(pendingOrder.id);
  });

  afterAll(async () => {
    vi.useRealTimers();
    await cleanup();
    await db.$disconnect();
  });

  it('tidak mengembalikan pdfPath di respons maupun skema', async () => {
    const { token } = await signAccessToken({
      id: ownerId,
      email: OWNER_EMAIL,
      role: 'USER',
    });
    const res = await app.fetch(
      new Request(`http://localhost/api/v1/orders/${paidOrderId}/invoice`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect('pdfPath' in body).toBe(false);
    expect(InvoiceDetailResponseSchema.safeParse(body).success).toBe(true);
  });

  it('membuat ulang signedUrl sehingga tetap bisa diunduh lebih dari 15 menit setelah lunas', async () => {
    const baseNow = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // Majukan jam 20 menit sejak pembayaran lunas (melewati TTL 15 menit signedUrl awal).
      vi.setSystemTime(new Date(baseNow + 20 * 60 * 1000));

      // URL lama yang disimpan saat lunas sudah kedaluwarsa -> 401.
      const staleRes = await app.fetch(new Request(`http://localhost${staleSignedUrl}`));
      expect(staleRes.status).toBe(401);

      const { token } = await signAccessToken({
        id: ownerId,
        email: OWNER_EMAIL,
        role: 'USER',
      });
      const invRes = await app.fetch(
        new Request(`http://localhost/api/v1/orders/${paidOrderId}/invoice`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(invRes.status).toBe(200);
      const parsed = InvoiceDetailResponseSchema.safeParse(await invRes.json());
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;

      const dlRes = await app.fetch(new Request(`http://localhost${parsed.data.signedUrl}`));
      expect(dlRes.status).toBe(200);
      expect(dlRes.headers.get('content-type')).toBe('application/pdf');
    } finally {
      vi.useRealTimers();
    }
  });

  it('menolak akses order milik user lain (404)', async () => {
    const { token } = await signAccessToken({
      id: otherId,
      email: OTHER_EMAIL,
      role: 'USER',
    });
    const res = await app.fetch(
      new Request(`http://localhost/api/v1/orders/${paidOrderId}/invoice`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(404);
  });

  it('menolak order yang masih PENDING_PAYMENT (404)', async () => {
    const { token } = await signAccessToken({
      id: ownerId,
      email: OWNER_EMAIL,
      role: 'USER',
    });
    const res = await app.fetch(
      new Request(`http://localhost/api/v1/orders/${pendingOrderId}/invoice`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(404);
  });
});
