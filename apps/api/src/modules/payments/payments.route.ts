// POST /orders/:id/pay + GET /orders/:id/invoice (M5).
// Source of truth: docs/PRD.md §6 P-03 (total dari server, tidak percaya client),
// P-05 (lunas hanya webhook), P-09 (integer rupiah).
import { Hono } from 'hono';
import { z } from 'zod';
import { PayRequestSchema } from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { createPayment } from '../../lib/payment-service';

const app = new Hono<{ Variables: AuthVariables }>();

function validateBody<T>(
  schema: z.ZodType<T>,
  body: unknown,
): { ok: true; data: T } | { ok: false; message: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return { ok: false, message: result.error.issues[0]?.message ?? 'Input tidak valid' };
  }
  return { ok: true, data: result.data };
}

async function parseJson(c: { req: { json: () => unknown } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

app.onError((err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

// ---- POST /api/v1/orders/:id/pay (USER: buat pembayaran QRIS/VA) ----
app.post(
  '/orders/:id/pay',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id: orderId } = c.req.param();
    const { id: userId } = c.get('user');

    const validation = validateBody(PayRequestSchema, await parseJson(c));
    if (!validation.ok) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: validation.message } }, 400);
    }
    const input = validation.data;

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
      return c.json(result, 201);
    } catch (err: any) {
      const code = err.message;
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
          { error: { code: 'CONFLICT', message: 'Pembayaran sudah ada untuk pesanan ini' } },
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
  }
);

export default app;
export { app };