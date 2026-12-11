// Payment service (M5).
// Source of truth: docs/PRD.md §6 P-03 (total dari server), P-05 (lunas hanya webhook),
// P-06 (idempotensi payment_events), P-07 (satu transaksi DB: payment→PAID, order→PAID,
// nomor nota INV/YYYY/MM/NNNNNN dari sequence, status_logs), P-09 (integer rupiah).
import { db } from '../lib/db';
import { getPaymentProvider, type PaymentProvider } from './payment-provider';
import type { Prisma } from '@lokala/db';
import { z } from 'zod';

const INVOICE_SEQUENCE_KEY = 'invoice_sequence';

// ---- Buat pembayaran (dipakai oleh POST /orders/:id/pay) ----
export async function createPayment({
  orderId,
  userId,
  method,
  bank,
}: {
  orderId: string;
  userId: string;
  method: 'QRIS' | 'VA';
  bank?: string | null;
}) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      totalAmount: true,
      payment: true,
    },
  });
  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (order.userId !== userId) {
    throw new Error('ORDER_NOT_OWNED');
  }
  if (order.status !== 'PENDING_PAYMENT') {
    throw new Error('ORDER_NOT_PENDING_PAYMENT');
  }
  if (order.payment) {
    throw new Error('PAYMENT_ALREADY_EXISTS');
  }

  const amount = order.totalAmount; // total dihitung server (P-03), integer rupiah
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error('INVALID_AMOUNT');
  }

  // DEFAULT_PAY_WINDOW_HOURS: batas waktu pembayaran default 2 jam.
  const DEFAULT_PAY_WINDOW_HOURS = 2;
  const payWindowSetting = await db.setting.findUnique({
    where: { key: 'payment_window_hours' },
  });
  const payWindowSchema = z.object({ hours: z.number().int().positive() });
  const payWindowParsed = payWindowSchema.safeParse(payWindowSetting?.value);
  const payWindowHours = payWindowParsed.success ? payWindowParsed.data.hours : DEFAULT_PAY_WINDOW_HOURS;
  const expiredAt = new Date(Date.now() + payWindowHours * 60 * 60 * 1000);

  const provider = getPaymentProvider();
  let providerRef: string;
  let qrString: string | null = null;
  let vaNumber: string | null = null;

  if (method === 'QRIS') {
    const res = await provider.createQris(orderId, amount, expiredAt);
    providerRef = res.providerRef;
    qrString = res.qrString;
  } else {
    const res = await provider.createVirtualAccount(
      orderId,
      amount,
      bank ?? 'bca',
      expiredAt,
    );
    providerRef = res.providerRef;
    vaNumber = res.vaNumber;
  }

  const payment = await db.payment.create({
    data: {
      orderId,
      method,
      status: 'PENDING',
      amount,
      providerRef,
      expiredAt,
      metadata: { provider: 'mock', method, bank: bank ?? null },
    },
  });

  return {
    paymentId: payment.id,
    method: payment.method,
    amount: payment.amount,
    providerRef: payment.providerRef,
    qrString,
    vaNumber,
    expiredAt: payment.expiredAt,
  };
}

// ---- Generate nomor nota INV/YYYY/MM/NNNNNN dari sequence (dengan row lock) ----
async function generateInvoiceNo(tx: Prisma.TransactionClient): Promise<string> {
  // Advisory lock transaksi-level mencegah race condition saat dua pembayaran
  // bersamaan menghasilkan nomor nota yang sama. Otomatis dilepas saat commit/rollback.
  await tx.$executeRawUnsafe(`SELECT pg_advisory_lock(hashtext($1))`, INVOICE_SEQUENCE_KEY);

  const locked = await tx.$queryRawUnsafe<
    Array<{ key: string; value: any }>
  >(`SELECT * FROM settings WHERE key = $1 FOR UPDATE`, INVOICE_SEQUENCE_KEY);

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  let lastNumber = 0;
  const existing = locked[0];
  if (existing) {
    const val = existing.value as { year?: number; month?: number; lastNumber?: number } | null;
    if (val && val.year === year && val.month === month && typeof val.lastNumber === 'number') {
      lastNumber = val.lastNumber;
    }
  }
  const nextNumber = lastNumber + 1;
  const invoiceNo = `INV/${year}/${String(month).padStart(2, '0')}/${String(nextNumber).padStart(6, '0')}`;

  await tx.setting.upsert({
    where: { key: INVOICE_SEQUENCE_KEY },
    update: {
      value: { year, month, lastNumber: nextNumber },
      updatedAt: new Date(),
    },
    create: {
      key: INVOICE_SEQUENCE_KEY,
      value: { year, month, lastNumber: nextNumber },
      description: 'Counter nomor nota INV/YYYY/MM/NNNNNN',
    },
  });

  return invoiceNo;
}

// ---- Catat perubahan status ----
async function statusLog(
  tx: Prisma.TransactionClient,
  args: {
    userId?: string | null;
    entityType: string;
    entityId: string;
    oldStatus?: string | null;
    newStatus: string;
  },
) {
  await tx.statusLog.create({
    data: {
      userId: args.userId ?? null,
      entityType: args.entityType,
      entityId: args.entityId,
      oldStatus: args.oldStatus ?? null,
      newStatus: args.newStatus,
    },
  });
}

// ---- Tandai lunas + terbit nota dalam SATU transaksi DB (P-07) ----
// Dipakai oleh webhook setelah verifikasi signature + idempotensi + cek amount + konfirmasi gateway.
export async function markPaidAndIssueInvoice({
  paymentId,
  providerRef,
  paidAt,
}: {
  paymentId: string;
  providerRef: string;
  paidAt?: Date;
}) {
  return await db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: true, invoice: true },
    });
    if (!payment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    if (payment.status === 'PAID') {
      // Idempotensi: sudah lunas, tidak buat nota baru.
      return { payment, invoice: payment.invoice, alreadyPaid: true };
    }
    if (payment.providerRef !== providerRef) {
      throw new Error('PROVIDER_REF_MISMATCH');
    }

    const order = payment.order;
    if (!order) {
      throw new Error('ORDER_NOT_FOUND');
    }
    if (order.status === 'PAID') {
      throw new Error('ORDER_ALREADY_PAID');
    }

    // 1. Payment → PAID
    const updatedPayment = await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'PAID',
        paidAt: paidAt ?? new Date(),
        providerRef,
      },
    });

    // 2. Order → PAID
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: 'PAID' },
    });

    // 3. Nomor nota dari sequence + buat Invoice
    const invoiceNo = await generateInvoiceNo(tx);
    const invoice = await tx.invoice.create({
      data: {
        orderId: order.id,
        invoiceNo,
        amount: updatedPayment.amount,
        pdfPath: null, // diisi oleh generateInvoicePdf di luar transaksi
        signedUrl: null,
        issuedAt: new Date(),
      },
    });

    // 4. Status log
    await statusLog(tx, {
      userId: null,
      entityType: 'Payment',
      entityId: paymentId,
      oldStatus: payment.status,
      newStatus: 'PAID',
    });
    await statusLog(tx, {
      userId: null,
      entityType: 'Order',
      entityId: order.id,
      oldStatus: order.status,
      newStatus: 'PAID',
    });

    return { payment: updatedPayment, order: updatedOrder, invoice, alreadyPaid: false };
  });
}

// ---- Simpan metadata PDF nota (di luar transaksi lunas, P-11) ----
export async function attachInvoicePdf({
  invoiceId,
  pdfPath,
  signedUrl,
}: {
  invoiceId: string;
  pdfPath: string;
  signedUrl: string;
}) {
  await db.invoice.update({
    where: { id: invoiceId },
    data: { pdfPath, signedUrl },
  });
}

// ---- Job kedaluwarsa: PENDING yang melewati expiredAt → EXPIRED ----
export async function expireOverduePayments() {
  const now = new Date();
  const overdue = await db.payment.findMany({
    where: { status: 'PENDING', expiredAt: { lt: now } },
    include: { order: true },
  });
  const results: Array<{ paymentId: string; orderId: string }> = [];
  for (const p of overdue) {
    await db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: p.id } });
      if (!payment || payment.status !== 'PENDING') return;
      await tx.payment.update({
        where: { id: p.id },
        data: { status: 'EXPIRED' },
      });
      if (p.order && p.order.status === 'PENDING_PAYMENT') {
        await tx.order.update({
          where: { id: p.order.id },
          data: { status: 'EXPIRED' },
        });
        await tx.orderDay.updateMany({
          where: { orderId: p.order.id, status: 'SCHEDULED' },
          data: { status: 'CANCELLED' },
        });
      }
      await statusLog(tx, {
        userId: null,
        entityType: 'Payment',
        entityId: p.id,
        oldStatus: 'PENDING',
        newStatus: 'EXPIRED',
      });
      await statusLog(tx, {
        userId: null,
        entityType: 'Order',
        entityId: p.order.id,
        oldStatus: 'PENDING_PAYMENT',
        newStatus: 'EXPIRED',
      });
    });
    results.push({ paymentId: p.id, orderId: p.orderId });
  }
  return results;
}

const DEFAULT_UNPAID_ORDER_EXPIRY_HOURS = 2;

// ---- Job kedaluwarsa pesanan belum dibayar (tanpa Payment atau melewati batas 2 jam) ----
export async function expireUnpaidOrders(expiryHours = DEFAULT_UNPAID_ORDER_EXPIRY_HOURS) {
  const cutoff = new Date(Date.now() - expiryHours * 60 * 60 * 1000);
  const overdueOrders = await db.order.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      createdAt: { lt: cutoff },
      OR: [{ payment: null }, { payment: { status: 'PENDING' } }],
    },
    include: { payment: true },
  });

  const results: Array<{ orderId: string }> = [];
  for (const order of overdueOrders) {
    await db.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: { id: order.id, status: 'PENDING_PAYMENT' },
        data: { status: 'EXPIRED' },
      });
      if (updated.count === 0) return;

      await tx.orderDay.updateMany({
        where: { orderId: order.id, status: 'SCHEDULED' },
        data: { status: 'CANCELLED' },
      });

      if (order.payment && order.payment.status === 'PENDING') {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { status: 'EXPIRED' },
        });
        await statusLog(tx, {
          userId: null,
          entityType: 'Payment',
          entityId: order.payment.id,
          oldStatus: 'PENDING',
          newStatus: 'EXPIRED',
        });
      }

      await statusLog(tx, {
        userId: null,
        entityType: 'Order',
        entityId: order.id,
        oldStatus: 'PENDING_PAYMENT',
        newStatus: 'EXPIRED',
      });
    });
    results.push({ orderId: order.id });
  }
  return results;
}

// ---- Rekonsiliasi: tanya status ke gateway untuk PENDING mendekati kedaluwarsa ----
export async function reconcilePendingPayments() {
  const provider = getPaymentProvider();
  const soon = new Date(Date.now() + 60 * 60 * 1000); // 1 jam ke depan
  const pending = await db.payment.findMany({
    where: { status: 'PENDING', expiredAt: { lte: soon } },
    include: { order: true },
  });
  const results: Array<{ providerRef: string; gatewayStatus: string; action: string }> = [];
  for (const p of pending) {
    if (!p.providerRef) {
      // ASUMSI: pembayaran tanpa providerRef tidak dapat direkonsiliasi ke gateway.
      console.warn(`Peringatan: pembayaran ${p.id} dilewati pada rekonsiliasi karena providerRef kosong`);
      results.push({ providerRef: '', gatewayStatus: 'SKIPPED', action: 'skipped' });
      continue;
    }
    const gw = await provider.getStatus(p.providerRef);
    if (gw.status === 'PAID') {
      await markPaidAndIssueInvoice({
        paymentId: p.id,
        providerRef: p.providerRef,
        paidAt: gw.paidAt,
      });
      results.push({ providerRef: p.providerRef, gatewayStatus: 'PAID', action: 'marked_paid' });
    } else if (gw.status === 'EXPIRED' || gw.status === 'FAILED') {
      await db.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: p.id },
          data: { status: gw.status },
        });
        await statusLog(tx, {
          userId: null,
          entityType: 'Payment',
          entityId: p.id,
          oldStatus: 'PENDING',
          newStatus: gw.status,
        });
        if (gw.status === 'EXPIRED' && p.order && p.order.status === 'PENDING_PAYMENT') {
          await tx.order.update({
            where: { id: p.order.id },
            data: { status: 'EXPIRED' },
          });
          await statusLog(tx, {
            userId: null,
            entityType: 'Order',
            entityId: p.order.id,
            oldStatus: p.order.status,
            newStatus: 'EXPIRED',
          });
        }
      });
      results.push({ providerRef: p.providerRef, gatewayStatus: gw.status, action: 'updated' });
    } else {
      results.push({ providerRef: p.providerRef, gatewayStatus: gw.status, action: 'no_change' });
    }
  }
  return results;
}

export { generateInvoiceNo };
export type { PaymentProvider };