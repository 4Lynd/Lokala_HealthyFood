// GET /orders/:id/invoice + GET /invoices/:id/download (M5).
// Source of truth: docs/PRD.md §6 P-11 (PDF di server, unduh lewat signed URL, cek kepemilikan).
import { Hono } from 'hono';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { validateSignedUrl, getInvoicePdfBuffer } from './invoice';

const app = new Hono<{ Variables: AuthVariables }>();

app.onError((err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

// ---- GET /api/v1/orders/:id/invoice (USER milik sendiri / ADMIN semua) ----
app.get(
  '/orders/:id/invoice',
  requireAuth,
  async (c) => {
    const { id: orderId } = c.req.param();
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
    return c.json(order.invoice, 200);
  }
);

// ---- GET /api/v1/invoices/:id/download (signed URL, cek kepemilikan) ----
app.get(
  '/invoices/:id/download',
  requireAuth,
  async (c) => {
    const { id: invoiceId } = c.req.param();
    const user = c.get('user');
    const token = c.req.query('token');
    const exp = c.req.query('exp');

    const invoice = await db.invoice.findUnique({
      where: { id: invoiceId },
      include: { order: true },
    });
    if (!invoice) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Nota tidak ditemukan' } }, 404);
    }
    // Cek kepemilikan.
    if (user.role !== 'ADMIN' && invoice.order.userId !== user.id) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Nota tidak ditemukan' } }, 404);
    }
    // Validasi signed URL.
    if (!token || !exp || !validateSignedUrl({ invoiceId, token, exp })) {
      return c.json({ error: { code: 'UNAUTHORIZED', message: 'Unduhan tidak valid atau kedaluwarsa' } }, 401);
    }
    const buffer = getInvoicePdfBuffer(invoiceId);
    if (!buffer) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'File nota tidak ditemukan' } }, 404);
    }
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoice.invoiceNo}.pdf"`,
        'Content-Length': String(buffer.length),
      },
    });
  }
);

export default app;
export { app };