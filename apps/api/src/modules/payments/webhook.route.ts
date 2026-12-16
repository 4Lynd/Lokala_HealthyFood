// POST /webhooks/payment (M5) — publik, dipanggil gateway.
// Urutan tetap sesuai skill payment-webhook:
// 1. Verifikasi signature. Gagal → 401.
// 2. Insert payment_events (event_id unik). Duplikat → 200 tanpa diproses ulang.
// 3. Cocokkan order_id + amount. Beda → tandai anomali, jangan lunas.
// 4. Konfirmasi status ke gateway.
// 5. Satu transaksi DB: payment→PAID, order→PAID, nomor nota INV/YYYY/MM/NNNNNN, status_logs.
// 6. PDF di luar transaksi. Balas 200 cepat.
import { Hono } from 'hono';
import { rateLimit } from '../../lib/rate-limit';
import { db } from '../../lib/db';
import { getPaymentProvider } from '../../lib/payment-provider';
import {
  markPaidAndIssueInvoice,
  attachInvoicePdf,
  isPrismaUniqueConstraintError,
  toInputJsonValue,
} from '../../lib/payment-service';
import { generateInvoicePdf, makeSignedUrl } from './invoice';

const app = new Hono();

app.use('*', rateLimit({ windowMs: 60_000, max: 120 }));

app.onError((_err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

async function parseRawBody(c: { req: { text: () => Promise<string> } }): Promise<string> {
  return await c.req.text();
}

async function recordPaymentEventOrDuplicate(data: {
  eventId: string;
  paymentId: string;
  eventType: string;
  rawPayload: unknown;
}): Promise<{ duplicate: boolean }> {
  try {
    await db.paymentEvent.create({
      data: {
        eventId: data.eventId,
        paymentId: data.paymentId,
        eventType: data.eventType,
        rawPayload: toInputJsonValue(data.rawPayload),
      },
    });
    return { duplicate: false };
  } catch (err: unknown) {
    if (isPrismaUniqueConstraintError(err)) {
      return { duplicate: true };
    }
    throw err;
  }
}

// ---- POST /api/v1/webhooks/payment (publik, gateway) ----
app.post(
  '/webhooks/payment',
  async (c) => {
    const provider = getPaymentProvider();
    const signature = c.req.header('x-signature') ?? null;
    const rawBody = await parseRawBody(c);

    // Langkah 1: verifikasi signature.
    const verified = await provider.verifyWebhook(signature, rawBody);
    if (!verified) {
      return c.json({ error: { code: 'UNAUTHORIZED', message: 'Signature webhook tidak valid' } }, 401);
    }

    // Langkah 2: idempotensi via payment_events (event_id unik).
    const existingEvent = await db.paymentEvent.findUnique({
      where: { eventId: verified.eventId },
      select: { id: true, eventId: true },
    });
    if (existingEvent) {
      return c.json({ received: true, duplicate: true }, 200);
    }

    // Langkah 3: cocokkan order_id dan amount dengan database.
    const order = await db.order.findUnique({
      where: { id: verified.orderId },
      include: { payment: true, user: true },
    });
    if (!order) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Order tidak ditemukan' } }, 404);
    }
    if (!order.payment) {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Pembayaran belum dibuat untuk order ini' } },
        409,
      );
    }
    if (!order.payment.providerRef) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Referensi pembayaran tidak ditemukan' } }, 404);
    }
    if (order.payment.amount !== verified.amount) {
      // Amount tidak cocok: tandai anomali, JANGAN lunas.
      const evt = await recordPaymentEventOrDuplicate({
        eventId: verified.eventId,
        paymentId: order.payment.id,
        eventType: verified.eventType + '.amount_mismatch',
        rawPayload: verified.rawPayload,
      });
      if (evt.duplicate) {
        return c.json({ received: true, duplicate: true }, 200);
      }
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Nominal webhook tidak cocok dengan order' } },
        400,
      );
    }
    if (order.payment.status === 'PAID' && order.status === 'PAID') {
      const evt = await recordPaymentEventOrDuplicate({
        eventId: verified.eventId,
        paymentId: order.payment.id,
        eventType: verified.eventType + '.already_paid',
        rawPayload: verified.rawPayload,
      });
      if (evt.duplicate) {
        return c.json({ received: true, duplicate: true }, 200);
      }
      return c.json({ received: true, alreadyPaid: true }, 200);
    }

    // Langkah 4: konfirmasi status ke gateway.
    const gwStatus = await provider.getStatus(order.payment.providerRef ?? '');
    if (gwStatus.status !== 'PAID') {
      return c.json({ error: { code: 'CONFLICT', message: 'Status gateway belum lunas' } }, 409);
    }

    // Langkah 5: satu transaksi DB: payment→PAID, order→PAID, nota, status_logs, payment_events.
    let result;
    try {
      result = await markPaidAndIssueInvoice({
        paymentId: order.payment.id,
        providerRef: order.payment.providerRef,
        paidAt: gwStatus.paidAt,
        webhookEvent: {
          eventId: verified.eventId,
          eventType: verified.eventType,
          rawPayload: verified.rawPayload,
        },
      });
    } catch (err: unknown) {
      if (isPrismaUniqueConstraintError(err)) {
        return c.json({ received: true, duplicate: true }, 200);
      }
      const code = err instanceof Error ? err.message : '';
      if (code === 'PAYMENT_NOT_FOUND' || code === 'PROVIDER_REF_MISMATCH') {
        return c.json({ error: { code: 'CONFLICT', message: 'Data pembayaran tidak konsisten' } }, 409);
      }
      throw err;
    }

    if (result.duplicate) {
      return c.json({ received: true, duplicate: true }, 200);
    }
    if (result.anomaly) {
      return c.json({ received: true, paid: false, anomaly: true }, 200);
    }
    if (result.alreadyPaid) {
      return c.json({ received: true, alreadyPaid: true }, 200);
    }

    // Langkah 6: PDF di luar transaksi (P-11).
    if (!result.alreadyPaid && result.invoice) {
      const payment = await db.payment.findUnique({
        where: { id: order.payment.id },
        select: { method: true, paidAt: true },
      });
      const orderDays = await db.orderDay.findMany({
        where: { orderId: order.id },
        orderBy: { dayOfWeek: 'asc' },
      });
      const items: Array<{ label: string; amount: number }> = orderDays.map((od) => ({
        label: `Hari ${od.dayOfWeek} ${od.mealSlot}${od.quantity > 1 ? ` x ${od.quantity}` : ''}`,
        amount: od.dayPrice * od.quantity,
      }));
      // Ongkir ditagihkan per sesi (OrderDay) dan sudah termasuk di amount nota,
      // jadi tampilkan sebagai satu baris agar jumlah item = amount.
      const deliveryTotal = orderDays.reduce((sum, od) => sum + od.deliveryFee, 0);
      if (deliveryTotal > 0) {
        items.push({ label: 'Ongkir', amount: deliveryTotal });
      }
      await generateInvoicePdf({
        invoiceId: result.invoice.id,
        invoiceNo: result.invoice.invoiceNo,
        issuedAt: result.invoice.issuedAt,
        orderId: order.id,
        method: payment?.method ?? '-',
        amount: result.invoice.amount,
        paidAt: payment?.paidAt ?? null,
        customerName: order.user?.email ?? order.userId,
        customerAddress: '-',
        items,
      });
      const { url: signedUrl } = makeSignedUrl(result.invoice.id);
      await attachInvoicePdf({
        invoiceId: result.invoice.id,
        pdfPath: `storage/invoices/${result.invoice.id}.pdf`,
        signedUrl,
      });
    }

    return c.json(
      { received: true, paid: true, invoiceNo: result.invoice?.invoiceNo ?? null },
      200,
    );
  }
);

export default app;
export { app };