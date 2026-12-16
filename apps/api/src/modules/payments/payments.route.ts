// POST /orders/:id/pay (M5).
// Source of truth: docs/PRD.md §6 P-03 (total dari server, tidak percaya client),
// P-05 (lunas hanya webhook), P-09 (integer rupiah).
import { createRoute, z } from '@hono/zod-openapi';
import { PayRequestSchema, PayResponseSchema } from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { createPayment } from '../../lib/payment-service';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const payOrderRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/pay',
  tags: ['Payments'],
  summary: 'Buat pembayaran QRIS atau Virtual Account untuk pesanan',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: z.object({ id: z.string().min(1) }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PayRequestSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Pembayaran berhasil dibuat',
      content: {
        'application/json': {
          schema: PayResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid atau bank belum diisi untuk VA'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Status pesanan tidak menunggu pembayaran atau pembayaran sudah ada'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

// ---- POST /api/v1/orders/:id/pay (USER: buat pembayaran QRIS/VA) ----
app.openapi(payOrderRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

  if (input.method === 'VA' && !input.bank) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Bank wajib diisi untuk VA' } },
      400,
    );
  }

  try {
    const result = await createPayment({
      orderId,
      userId,
      method: input.method,
      bank: input.bank ?? null,
    });
    return c.json(
      PayResponseSchema.parse({
        paymentId: result.paymentId,
        method: result.method,
        amount: result.amount,
        providerRef: result.providerRef,
        qrString: result.qrString,
        vaNumber: result.vaNumber,
        expiredAt:
          result.expiredAt instanceof Date
            ? result.expiredAt.toISOString()
            : result.expiredAt,
      }),
      201,
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (code === 'ORDER_NOT_OWNED') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (code === 'ORDER_NOT_PENDING_PAYMENT') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Pesanan tidak dalam status menunggu pembayaran' } },
        409,
      );
    }
    if (code === 'PAYMENT_ALREADY_EXISTS') {
      return c.json(
        {
          error: {
            code: 'PAYMENT_ALREADY_EXISTS',
            message: 'Pembayaran sudah ada untuk pesanan ini',
          },
        },
        409,
      );
    }
    if (code === 'INVALID_AMOUNT') {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Total pesanan tidak valid' } },
        400,
      );
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }
});

export default app;
export { app };