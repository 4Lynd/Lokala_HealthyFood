// Refund service (M6).
// Source of truth: docs/PRD.md §7 (refund),
// R-01 (ajukan per hari sebelum batas, eligibility dari waktu pengajuan),
// R-03 (alur REQUESTED→APPROVED/REJECTED→PROCESSING→REFUNDED/FAILED),
// R-04 (nominal dari server, total refund ≤ dana dibayar, row lock),
// R-06 (idempotency_key unik), R-07 (nota RFD/YYYY/MM/NNNNNN),
// R-08 (hari dibatalkan keluar dari rekap chef dan rute kurir),
// R-09 (audit log setiap aksi).
import { db } from '../lib/db';
import { Prisma } from '@lokala/db';
import { isPastDeadline, sessionDeadlineUtc } from '@lokala/shared';
import { loadScheduleSettings } from './schedule-settings';
type RefundStatus = Prisma.RefundGetPayload<object>['status'];

const REFUND_SEQUENCE_KEY = 'refund_sequence';

export function sanitizeReason(reason: string | null | undefined): string | null {
  if (reason === null || reason === undefined) return null;
  const cleaned = reason
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  return cleaned.slice(0, 500) || null;
}

async function statusLog(
  tx: Prisma.TransactionClient,
  args: {
    userId?: string | null;
    entityType: string;
    entityId: string;
    oldStatus?: string | null;
    newStatus: string;
  }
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

async function auditLog(
  tx: Prisma.TransactionClient,
  args: {
    userId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    oldValues?: unknown;
    newValues?: unknown;
  }
) {
  await tx.auditLog.create({
    data: {
      userId: args.userId ?? null,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId,
      ...(args.oldValues !== undefined && { oldValues: args.oldValues as Prisma.InputJsonValue }),
      ...(args.newValues !== undefined && { newValues: args.newValues as Prisma.InputJsonValue }),
    },
  });
}

async function generateRefundNo(tx: Prisma.TransactionClient): Promise<string> {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, REFUND_SEQUENCE_KEY);
  const locked = await tx.$queryRawUnsafe<Array<{ key: string; value: unknown }>>(
    `SELECT * FROM settings WHERE key = $1 FOR UPDATE`,
    REFUND_SEQUENCE_KEY
  );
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
  const rfdNo = `RFD/${year}/${String(month).padStart(2, '0')}/${String(nextNumber).padStart(6, '0')}`;
  await tx.setting.upsert({
    where: { key: REFUND_SEQUENCE_KEY },
    update: { value: { year, month, lastNumber: nextNumber }, updatedAt: new Date() },
    create: {
      key: REFUND_SEQUENCE_KEY,
      value: { year, month, lastNumber: nextNumber },
      description: 'Counter nomor nota pembatalan RFD/YYYY/MM/NNNNNN',
    },
  });
  return rfdNo;
}

// Total refund aktif untuk order ini. excludeRefundId digunakan saat APPROVE agar
// refund yang sedang di-approve tidak dihitung dua kali pada pengecekan dana.
// statuses adalah daftar status yang ikut dihitung (mis. semua aktif saat pengajuan,
// atau hanya komit saat approve agar REFUND REQUESTED lain tidak menimpa cek dana).
async function totalProcessedRefundForOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  statuses: RefundStatus[],
  excludeRefundId?: string
): Promise<number> {
  const refunds = await tx.refund.findMany({
    where: {
      orderDay: { orderId },
      ...(excludeRefundId ? { id: { not: excludeRefundId } } : {}),
      status: { in: statuses },
    },
    select: { amount: true },
  });
  return refunds.reduce((sum, r) => sum + r.amount, 0);
}

// ---- Pengajuan pembatalan per hari (USER) ----
export async function requestCancelDay({
  orderId,
  dayId,
  userId,
  reason,
  now = new Date(),
}: {
  orderId: string;
  dayId: string;
  userId: string;
  reason?: string | null;
  now?: Date;
}) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      weekStart: true,
      payment: { select: { id: true, status: true, amount: true } },
    },
  });
  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (order.userId !== userId) {
    throw new Error('ORDER_NOT_OWNED');
  }
  if (order.status !== 'PAID') {
    throw new Error('ORDER_NOT_PAID');
  }
  if (
    !order.payment ||
    (order.payment.status !== 'PAID' && order.payment.status !== 'PARTIALLY_REFUNDED')
  ) {
    throw new Error('PAYMENT_NOT_PAID');
  }

  const cleanReason = sanitizeReason(reason);
  const idempotencyKey = `refund-${dayId}`;

  return await db.$transaction(async (tx) => {
    // Row lock pada payment terkait order (R-04).
    const payment = await tx.payment.findFirst({
      where: { orderId },
    });
    if (!payment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    await tx.$executeRawUnsafe(`SELECT * FROM payments WHERE id = $1 FOR UPDATE`, payment.id);
    const lockedPayment = await tx.payment.findUnique({
      where: { id: payment.id },
    });
    if (!lockedPayment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    if (lockedPayment.status !== 'PAID' && lockedPayment.status !== 'PARTIALLY_REFUNDED') {
      throw new Error('PAYMENT_NOT_PAID');
    }

    const orderDay = await tx.orderDay.findUnique({
      where: { id: dayId },
      select: {
        id: true,
        orderId: true,
        dayOfWeek: true,
        mealSlot: true,
        quantity: true,
        status: true,
        dayPrice: true,
        deliveryFee: true,
      },
    });
    if (!orderDay || orderDay.orderId !== order.id) {
      throw new Error('ORDER_DAY_NOT_FOUND');
    }

    // R-01: pembatalan harus diajukan sebelum batas waktu (default 12 jam sebelum chefStart sesi).
    const scheduleSettings = await loadScheduleSettings(tx);
    const cancelDeadline = sessionDeadlineUtc({
      weekStart: order.weekStart,
      dayOfWeek: orderDay.dayOfWeek,
      mealSlot: orderDay.mealSlot,
      windows: scheduleSettings.windows,
      hoursBeforeChefStart: scheduleSettings.cancellationWindowHours,
    });
    if (isPastDeadline(now, cancelDeadline)) {
      throw new Error('CANCELLATION_DEADLINE_PASSED');
    }

    // R-02: hanya SCHEDULED yang bisa dibatalkan. Conditional update agar atomic.
    const updated = await tx.orderDay.updateMany({
      where: { id: dayId, status: 'SCHEDULED' },
      data: { status: 'CANCEL_PENDING' },
    });
    if (updated.count !== 1) {
      throw new Error('ORDER_DAY_NOT_ELIGIBLE');
    }

    // Satu OrderDay hanya boleh satu refund (unique orderDayId).
    const existingRefund = await tx.refund.findUnique({ where: { orderDayId: dayId } });
    if (existingRefund) {
      throw new Error('REFUND_ALREADY_EXISTS');
    }

    // Nominal refund per sesi = (harga per box x jumlah box) + ongkir sesi itu.
    const dayAmount = orderDay.dayPrice * orderDay.quantity + orderDay.deliveryFee;
    if (!Number.isInteger(dayAmount) || dayAmount <= 0) {
      throw new Error('INVALID_AMOUNT');
    }

    // R-04: total refund aktif tidak boleh melebihi dana dibayar.
    const processed = await totalProcessedRefundForOrder(tx, order.id, [
      'REQUESTED',
      'APPROVED',
      'PROCESSING',
      'REFUNDED',
    ]);
    if (processed + dayAmount > lockedPayment.amount) {
      throw new Error('REFUND_EXCEEDS_PAID_AMOUNT');
    }

    let refund: Prisma.RefundGetPayload<object>;
    try {
      refund = await tx.refund.create({
        data: {
          orderDayId: dayId,
          userId,
          status: 'REQUESTED',
          amount: dayAmount,
          idempotencyKey,
          reason: cleanReason,
        },
      });
    } catch (err) {
      // Prisma P2002: unique constraint on orderDayId / idempotencyKey.
      if (err && typeof err === 'object' && 'code' in err && err.code === 'P2002') {
        throw new Error('REFUND_ALREADY_EXISTS');
      }
      throw err;
    }

    await tx.refundItem.create({
      data: {
        refundId: refund.id,
        dayOfWeek: orderDay.dayOfWeek,
        // Rincian item = (harga per box x jumlah box) + ongkir sesi, agar jumlah
        // item sama dengan Refund.amount (ongkir ikut dikembalikan).
        dayAmount: orderDay.dayPrice * orderDay.quantity + orderDay.deliveryFee,
      },
    });

    await statusLog(tx, {
      userId,
      entityType: 'OrderDay',
      entityId: dayId,
      oldStatus: 'SCHEDULED',
      newStatus: 'CANCEL_PENDING',
    });
    await statusLog(tx, {
      userId,
      entityType: 'Refund',
      entityId: refund.id,
      oldStatus: null,
      newStatus: 'REQUESTED',
    });
    await auditLog(tx, {
      userId,
      action: 'REFUND_REQUESTED',
      entityType: 'Refund',
      entityId: refund.id,
      newValues: { orderDayId: dayId, amount: dayAmount, reason: cleanReason },
    });
    return refund;
  });
}

// ---- Setujui / tolak / proses refund (ADMIN) ----
export async function processRefund({
  refundId,
  action,
  adminId,
  adminNote,
  referenceNumber,
  rejectionReason,
}: {
  refundId: string;
  action: 'APPROVE' | 'REJECT' | 'PROCESS';
  adminId: string;
  adminNote?: string | null;
  referenceNumber?: string | null;
  rejectionReason?: string | null;
}) {
  if (action === 'REJECT') {
    const cleanReasonCheck = sanitizeReason(rejectionReason);
    if (!cleanReasonCheck) {
      throw new Error('REJECTION_REASON_REQUIRED');
    }
  }
  if (action === 'PROCESS') {
    const refNumCheck = referenceNumber?.trim();
    if (!refNumCheck) {
      throw new Error('REFERENCE_NUMBER_REQUIRED');
    }
  }

  return await db.$transaction(async (tx) => {
    const initialRefund = await tx.refund.findUnique({
      where: { id: refundId },
      select: {
        id: true,
        orderDay: { select: { orderId: true } },
      },
    });
    if (!initialRefund) {
      throw new Error('REFUND_NOT_FOUND');
    }

    // Row lock pada payment terkait order (R-04) sebelum membaca ulang status refund
    // agar aksi konkuren pada refund atau order yang sama diserialisasi tanpa deadlock.
    const payment = await tx.payment.findFirst({
      where: { orderId: initialRefund.orderDay.orderId },
    });
    if (!payment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    await tx.$executeRawUnsafe(`SELECT * FROM payments WHERE id = $1 FOR UPDATE`, payment.id);
    const lockedPayment = await tx.payment.findUnique({
      where: { id: payment.id },
    });
    if (!lockedPayment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }

    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: { orderDay: { include: { order: true } } },
    });
    if (!refund) {
      throw new Error('REFUND_NOT_FOUND');
    }

    const order = refund.orderDay.order;
    const paidAmount = lockedPayment.amount;

    if (action === 'APPROVE') {
      if (refund.status !== 'REQUESTED') {
        throw new Error('REFUND_NOT_REQUESTED');
      }
      // R-04: total refund tidak boleh melebihi dana dibayar.
      const processed = await totalProcessedRefundForOrder(
        tx,
        order.id,
        ['APPROVED', 'PROCESSING', 'REFUNDED'],
        refundId,
      );
      if (processed + refund.amount > paidAmount) {
        throw new Error('REFUND_EXCEEDS_PAID_AMOUNT');
      }
      const claimed = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED' },
        data: { status: 'APPROVED', adminId },
      });
      if (claimed.count !== 1) {
        throw new Error('REFUND_NOT_REQUESTED');
      }
      const updatedRefund = await tx.refund.findUnique({
        where: { id: refundId },
      });
      if (!updatedRefund) {
        throw new Error('REFUND_NOT_FOUND');
      }
      await tx.orderDay.update({
        where: { id: refund.orderDayId },
        data: { status: 'CANCELLED' },
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'Refund',
        entityId: refundId,
        oldStatus: 'REQUESTED',
        newStatus: 'APPROVED',
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'OrderDay',
        entityId: refund.orderDayId,
        oldStatus: 'CANCEL_PENDING',
        newStatus: 'CANCELLED',
      });
      await auditLog(tx, {
        userId: adminId,
        action: 'REFUND_APPROVED',
        entityType: 'Refund',
        entityId: refundId,
        newValues: { adminNote, approvedAmount: refund.amount },
      });
      return { refund: updatedRefund, action: 'APPROVE' as const };
    }

    if (action === 'REJECT') {
      const cleanReason = sanitizeReason(rejectionReason);
      if (!cleanReason) {
        throw new Error('REJECTION_REASON_REQUIRED');
      }
      if (refund.status !== 'REQUESTED') {
        throw new Error('REFUND_NOT_REQUESTED');
      }
      const claimed = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED' },
        data: { status: 'REJECTED', adminId, reason: cleanReason },
      });
      if (claimed.count !== 1) {
        throw new Error('REFUND_NOT_REQUESTED');
      }
      const updatedRefund = await tx.refund.findUnique({
        where: { id: refundId },
      });
      if (!updatedRefund) {
        throw new Error('REFUND_NOT_FOUND');
      }
      await tx.orderDay.update({
        where: { id: refund.orderDayId },
        data: { status: 'SCHEDULED' },
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'Refund',
        entityId: refundId,
        oldStatus: 'REQUESTED',
        newStatus: 'REJECTED',
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'OrderDay',
        entityId: refund.orderDayId,
        oldStatus: 'CANCEL_PENDING',
        newStatus: 'SCHEDULED',
      });
      await auditLog(tx, {
        userId: adminId,
        action: 'REFUND_REJECTED',
        entityType: 'Refund',
        entityId: refundId,
        newValues: { rejectionReason: cleanReason, adminNote },
      });
      return { refund: updatedRefund, action: 'REJECT' as const };
    }

    if (action === 'PROCESS') {
      const refNum = referenceNumber?.trim();
      if (!refNum) {
        throw new Error('REFERENCE_NUMBER_REQUIRED');
      }
      if (refund.status !== 'APPROVED') {
        throw new Error('REFUND_NOT_APPROVED');
      }
      // Jalur MANUAL: admin isi nomor referensi, disimpan ke gatewayRef.
      const rfdNo = await generateRefundNo(tx); // R-07
      const now = new Date();
      const claimed = await tx.refund.updateMany({
        where: { id: refundId, status: 'APPROVED' },
        data: {
          status: 'REFUNDED',
          gatewayRef: refNum,
          rfdNo,
          processedAt: now,
        },
      });
      if (claimed.count !== 1) {
        throw new Error('REFUND_NOT_APPROVED');
      }
      const updatedRefund = await tx.refund.findUnique({
        where: { id: refundId },
      });
      if (!updatedRefund) {
        throw new Error('REFUND_NOT_FOUND');
      }
      const totalRefunded = await totalProcessedRefundForOrder(tx, order.id, ['REFUNDED']);
      const newPaymentStatus =
        totalRefunded >= paidAmount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      await tx.payment.update({
        where: { id: lockedPayment.id },
        data: { status: newPaymentStatus },
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'Refund',
        entityId: refundId,
        oldStatus: 'APPROVED',
        newStatus: 'REFUNDED',
      });
      await statusLog(tx, {
        userId: adminId,
        entityType: 'Payment',
        entityId: lockedPayment.id,
        oldStatus: lockedPayment.status,
        newStatus: newPaymentStatus,
      });
      await auditLog(tx, {
        userId: adminId,
        action: 'REFUND_PROCESSED',
        entityType: 'Refund',
        entityId: refundId,
        oldValues: { status: 'APPROVED' },
        newValues: { status: 'REFUNDED', rfdNo, gatewayRef: refNum, processedAt: now },
      });
      return {
        refund: updatedRefund,
        action: 'PROCESS' as const,
        rfdNo,
        paymentStatus: newPaymentStatus,
      };
    }

    throw new Error('INVALID_REFUND_ACTION');
  });
}

// ---- Daftar semua refund (ADMIN) ----
export async function listRefunds() {
  return await db.refund.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      orderDay: {
        include: {
          order: {
            select: { id: true, userId: true, status: true, weekStart: true },
          },
        },
      },
      user: { select: { id: true, email: true, role: true } },
      admin: { select: { id: true, email: true, role: true } },
    },
  });
}
