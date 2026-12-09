// GET /orders/:id/invoice + GET /invoices/:id/download (M5).
// Source of truth: docs/PRD.md §6 P-11 (PDF di server, unduh lewat signed URL, cek kepemilikan).
import { createRoute, z } from '@hono/zod-openapi';
import { requireAuth, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { makeSignedUrl, validateSignedUrl, getInvoicePdfBuffer } from './invoice';

export const InvoiceDetailResponseSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  invoiceNo: z.string(),
  amount: z.number().int(),
  signedUrl: z.string(),
  issuedAt: z.string().datetime(),
});

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const getOrderInvoiceRoute = createRoute({
  method: 'get',
  path: '/orders/{id}/invoice',
  tags: ['Invoices'],
  summary: 'Ambil metadata nota pesanan (User pemilik / Admin)',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  request: {
    params: z.object({ id: z.string().min(1) }),
  },
  responses: {
    200: {
      description: 'Metadata nota pesanan',
      content: {
        'application/json': {
          schema: InvoiceDetailResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    404: jsonErrorResponse('Pesanan atau nota tidak ditemukan'),
  },
});

// ---- GET /api/v1/orders/:id/invoice (USER milik sendiri / ADMIN semua) ----
app.openapi(getOrderInvoiceRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const user = c.get('user');

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { invoice: true },
  });
  if (!order) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
  }
  // Cek kepemilikan (IDOR -> 404).
  if (user.role !== 'ADMIN' && order.userId !== user.id) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
  }
  if (!order.invoice) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Nota belum tersedia (pesanan belum lunas)' } },
      404,
    );
  }
  const { url: freshSignedUrl } = makeSignedUrl(order.invoice.id);
  return c.json(
    InvoiceDetailResponseSchema.parse({
      id: order.invoice.id,
      orderId: order.invoice.orderId,
      invoiceNo: order.invoice.invoiceNo,
      amount: order.invoice.amount,
      signedUrl: freshSignedUrl,
      issuedAt: order.invoice.issuedAt.toISOString(),
    }),
    200,
  );
});

const downloadInvoiceRoute = createRoute({
  method: 'get',
  path: '/invoices/{id}/download',
  tags: ['Invoices'],
  summary: 'Unduh PDF nota lewat signed URL',
  request: {
    params: z.object({ id: z.string().min(1) }),
    query: z.object({
      token: z.string().min(1),
      exp: z.string().min(1),
    }),
  },
  responses: {
    200: {
      description: 'File PDF nota pembayaran',
      content: {
        'application/pdf': {
          schema: z.string().openapi({ format: 'binary' }),
        },
      },
    },
    401: jsonErrorResponse('Token atau tanda tangan tidak valid atau kedaluwarsa'),
    404: jsonErrorResponse('Nota atau file nota tidak ditemukan'),
  },
});

// ---- GET /api/v1/invoices/:id/download (signed URL) ----
// Signed URL dengan HMAC adalah autentikasi sendiri; tidak memerlukan Bearer token.
app.openapi(
  downloadInvoiceRoute,
  async (c) => {
    const { id: invoiceId } = c.req.valid('param');
    const { token, exp } = c.req.valid('query');

    const invoice = await db.invoice.findUnique({
      where: { id: invoiceId },
      include: { order: true },
    });
    if (!invoice) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Nota tidak ditemukan' } }, 404);
    }
    // Validasi signed URL (autentikasi + kedaluwarsa).
    if (!validateSignedUrl({ invoiceId, token, exp })) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Unduhan tidak valid atau kedaluwarsa' } },
        401,
      );
    }
    const buffer = getInvoicePdfBuffer(invoiceId);
    if (!buffer) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'File nota tidak ditemukan' } }, 404);
    }
    return c.body(new Uint8Array(buffer), 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoice.invoiceNo}.pdf"`,
      'Content-Length': String(buffer.length),
    });
  },
  (result, c) => {
    if (!result.success) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Unduhan tidak valid atau kedaluwarsa' } },
        401,
      );
    }
  },
);

export default app;
export { app };