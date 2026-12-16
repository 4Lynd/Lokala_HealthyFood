// Payment service (M5 + Manual Payment).
// Source of truth: docs/PRD.md §6 P-03 (total dari server), P-05 (lunas hanya dari webhook / verifikasi admin),
// P-06 (idempotensi payment_events), P-07 (satu transaksi DB: payment→PAID, order→PAID,
// nomor nota INV/YYYY/MM/NNNNNN dari sequence, status_logs), P-09 (integer rupiah).
import { randomInt } from 'node:crypto';
import { Prisma } from '@lokala/db';
import {
  PAYMENT_BANK_ACCOUNT_KEY,
  PAYMENT_QRIS_IMAGE_KEY,
  PaymentBankAccountSettingSchema,
  type BankTransferDestination,
  type PaymentInstructionResponse,
  type PaymentProofSummary,
  type ProofPhotoMimeType,
} from '@lokala/shared';
import { z } from 'zod';
import { db } from '../lib/db';
import { generateInvoicePdf, makeSignedUrl } from '../modules/payments/invoice';
import { getPaymentProvider, type PaymentProvider } from './payment-provider';
import {
  deletePaymentProofFile,
  readPaymentProofFile,
  readPaymentQrisFile,
  savePaymentProofFile,
} from './payment-proof-storage';

const INVOICE_SEQUENCE_KEY = 'invoice_sequence';
const MANUAL_UNIQUE_CODE_LOCK_KEY = 'manual_payment_unique_code';
const MANUAL_REJECTION_EXTENSION_HOURS = 2;

const InvoiceSequenceValueSchema = z.object({
  year: z.number().int(),
  month: z.number().int(),
  lastNumber: z.number().int(),
});

export const StoredQrisSettingValueSchema = z.object({
  fileName: z.string().regex(/^[0-9a-f]{32}\.(jpg|png|webp)$/),
  uploadedAt: z.string().datetime(),
});

export type StoredQrisSettingValue = z.infer<typeof StoredQrisSettingValueSchema>;

export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  const hiddenLen = Math.max(4, trimmed.length - 4);
  return `${'*'.repeat(hiddenLen)}${trimmed.slice(-4)}`;
}

export function sanitizeRejectionReason(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim()
    .slice(0, 500);
}

export function isPrismaUniqueConstraintError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) {
    return false;
  }
  return err.code === 'P2002';
}

function toNullableJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toNullableJsonValue(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = toNullableJsonValue(v);
      }
    }
    return out;
  }
  return String(value);
}

export function toInputJsonValue(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  const converted = toNullableJsonValue(value);
  return converted === null ? Prisma.JsonNull : converted;
}

type DbClientLike = Pick<typeof db, 'setting'>;

export async function loadManualPaymentSettings(client: DbClientLike = db): Promise<{
  bankAccount: BankTransferDestination | null;
  qris: StoredQrisSettingValue | null;
}> {
  const rows = await client.setting.findMany({
    where: {
      key: { in: [PAYMENT_BANK_ACCOUNT_KEY, PAYMENT_QRIS_IMAGE_KEY] },
    },
  });
  let bankAccount: BankTransferDestination | null = null;
  let qris: StoredQrisSettingValue | null = null;

  for (const row of rows) {
    if (row.key === PAYMENT_BANK_ACCOUNT_KEY) {
      const parsed = PaymentBankAccountSettingSchema.safeParse(row.value);
      if (parsed.success && parsed.data !== null) {
        bankAccount = parsed.data;
      }
    } else if (row.key === PAYMENT_QRIS_IMAGE_KEY) {
      const parsed = StoredQrisSettingValueSchema.safeParse(row.value);
      if (parsed.success) {
        qris = parsed.data;
      }
    }
  }

  return { bankAccount, qris };
}

async function allocateManualUniqueCode(tx: Prisma.TransactionClient): Promise<number> {
  // Transaction-level advisory lock guarantees concurrent manual payments never pick
  // the same 3-digit unique code among active waiting payments.
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtext($1))`,
    MANUAL_UNIQUE_CODE_LOCK_KEY,
  );

  const activePayments = await tx.payment.findMany({
    where: {
      status: { in: ['PENDING', 'AWAITING_VERIFICATION'] },
      uniqueCode: { not: null },
    },
    select: { uniqueCode: true },
  });

  const usedCodes = new Set<number>();
  for (const item of activePayments) {
    if (typeof item.uniqueCode === 'number') {
      usedCodes.add(item.uniqueCode);
    }
  }

  const available: number[] = [];
  for (let code = 100; code <= 999; code += 1) {
    if (!usedCodes.has(code)) {
      available.push(code);
    }
  }

  if (available.length === 0) {
    throw new Error('UNIQUE_CODE_EXHAUSTED');
  }

  const chosen = available[randomInt(0, available.length)];
  if (chosen === undefined) {
    throw new Error('UNIQUE_CODE_EXHAUSTED');
  }
  return chosen;
}

export function serializePaymentProofSummary(proof: {
  id: string;
  uploadedAt: Date;
  reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
}): PaymentProofSummary {
  return {
    id: proof.id,
    uploadedAt: proof.uploadedAt.toISOString(),
    reviewStatus: proof.reviewStatus,
    rejectionReason: proof.rejectionReason,
    reviewedById: proof.reviewedById,
    reviewedAt: proof.reviewedAt ? proof.reviewedAt.toISOString() : null,
  };
}

// ---- Buat pembayaran (dipakai oleh POST /orders/:id/pay) ----
export async function createPayment({
  orderId,
  userId,
  method,
  bank,
}: {
  orderId: string;
  userId: string;
  method: 'QRIS' | 'VA' | 'BANK_TRANSFER';
  bank?: string | null;
}) {
  const provider = getPaymentProvider();

  if (provider.name === 'manual' && method === 'VA') {
    throw new Error('METHOD_NOT_SUPPORTED');
  }
  if (provider.name === 'mock' && method === 'BANK_TRANSFER') {
    throw new Error('METHOD_NOT_SUPPORTED');
  }

  try {
    return await db.$transaction(async (tx) => {
      // Kunci baris order agar pemanggilan POST /orders/:id/pay bersamaan diserialisasi
      // sebelum memanggil provider dan menulis ke tabel payments.
      const lockedOrders = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM orders WHERE id = $1 FOR UPDATE`,
        orderId,
      );
      if (lockedOrders.length === 0) {
        throw new Error('ORDER_NOT_FOUND');
      }

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          userId: true,
          status: true,
          totalAmount: true,
          payment: { select: { id: true } },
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
      const payWindowSetting = await tx.setting.findUnique({
        where: { key: 'payment_window_hours' },
      });
      const payWindowSchema = z.object({ hours: z.number().int().positive() });
      const payWindowParsed = payWindowSchema.safeParse(payWindowSetting?.value);
      const payWindowHours = payWindowParsed.success
        ? payWindowParsed.data.hours
        : DEFAULT_PAY_WINDOW_HOURS;
      const expiredAt = new Date(Date.now() + payWindowHours * 60 * 60 * 1000);

      let providerRef: string;
      let qrString: string | null = null;
      let vaNumber: string | null = null;
      let uniqueCode: number | null = null;
      let qrisImageUrl: string | null = null;
      let bankTransfer: BankTransferDestination | null = null;

      if (provider.name === 'manual') {
        const manualSettings = await loadManualPaymentSettings(tx);
        if (method === 'QRIS') {
          if (!manualSettings.qris) {
            throw new Error('QRIS_SETTING_NOT_CONFIGURED');
          }
          const res = await provider.createQris(orderId, amount, expiredAt);
          providerRef = res.providerRef;
          qrisImageUrl = `/api/v1/orders/${orderId}/payment/qris`;
        } else {
          if (!manualSettings.bankAccount) {
            throw new Error('BANK_SETTING_NOT_CONFIGURED');
          }
          const res = await provider.createBankTransfer(orderId, amount, expiredAt);
          providerRef = res.providerRef;
          bankTransfer = manualSettings.bankAccount;
        }
        uniqueCode = await allocateManualUniqueCode(tx);
      } else {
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
      }

      const payment = await tx.payment.create({
        data: {
          orderId,
          method,
          status: 'PENDING',
          amount,
          uniqueCode,
          providerRef,
          expiredAt,
          metadata:
            provider.name === 'manual'
              ? { provider: 'manual', method }
              : { provider: 'mock', method, bank: bank ?? null },
        },
      });

      return {
        paymentId: payment.id,
        method: payment.method,
        status: payment.status,
        amount: payment.amount,
        uniqueCode: payment.uniqueCode,
        payableAmount: payment.amount + (payment.uniqueCode ?? 0),
        providerRef,
        qrString,
        vaNumber,
        qrisImageUrl,
        bankTransfer,
        expiredAt: payment.expiredAt ?? expiredAt,
      };
    });
  } catch (err: unknown) {
    if (isPrismaUniqueConstraintError(err)) {
      throw new Error('PAYMENT_ALREADY_EXISTS');
    }
    throw err;
  }
}

// ---- Ambil instruksi & status pembayaran pesanan (GET /orders/:id/payment) ----
export async function getOrderPaymentInstruction({
  orderId,
  requesterId,
  requesterRole,
}: {
  orderId: string;
  requesterId: string;
  requesterRole: string;
}): Promise<PaymentInstructionResponse> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      payment: {
        include: {
          paymentProofs: {
            orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
          },
        },
      },
    },
  });

  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (requesterRole !== 'ADMIN' && order.userId !== requesterId) {
    throw new Error('ORDER_NOT_OWNED');
  }
  if (!order.payment) {
    throw new Error('PAYMENT_NOT_FOUND');
  }

  const payment = order.payment;
  const isManualPayment =
    payment.uniqueCode !== null ||
    payment.method === 'BANK_TRANSFER' ||
    (typeof payment.metadata === 'object' &&
      payment.metadata !== null &&
      'provider' in payment.metadata &&
      payment.metadata.provider === 'manual');

  // Data rekening / gambar QRIS hanya boleh dibaca ADMIN atau USER pemilik order PENDING_PAYMENT.
  const canReadDestination =
    isManualPayment && (requesterRole === 'ADMIN' || order.status === 'PENDING_PAYMENT');

  let qrisImageUrl: string | null = null;
  let bankTransfer: BankTransferDestination | null = null;

  if (canReadDestination) {
    const manualSettings = await loadManualPaymentSettings();
    if (payment.method === 'QRIS' && manualSettings.qris) {
      qrisImageUrl = `/api/v1/orders/${order.id}/payment/qris`;
    } else if (payment.method === 'BANK_TRANSFER' && manualSettings.bankAccount) {
      bankTransfer = manualSettings.bankAccount;
    }
  }

  const latestProofRow = payment.paymentProofs[0] ?? null;
  const latestProof = latestProofRow ? serializePaymentProofSummary(latestProofRow) : null;
  const rejectionReason =
    latestProof && latestProof.reviewStatus === 'REJECTED'
      ? latestProof.rejectionReason
      : null;

  return {
    paymentId: payment.id,
    orderId: order.id,
    method: payment.method,
    status: payment.status,
    amount: payment.amount,
    uniqueCode: payment.uniqueCode,
    payableAmount: payment.amount + (payment.uniqueCode ?? 0),
    providerRef: payment.providerRef,
    qrString: null,
    vaNumber: null,
    qrisImageUrl,
    bankTransfer,
    expiredAt: payment.expiredAt ? payment.expiredAt.toISOString() : null,
    paidAt: payment.paidAt ? payment.paidAt.toISOString() : null,
    hasProof: latestProof !== null,
    proofImageUrl: latestProof ? `/api/v1/orders/${order.id}/payment/proof` : null,
    rejectionReason,
    latestProof,
  };
}

// ---- Baca gambar QRIS DANA Bisnis untuk order PENDING_PAYMENT (USER pemilik / ADMIN) ----
export async function readOrderPaymentQrisImage({
  orderId,
  requesterId,
  requesterRole,
}: {
  orderId: string;
  requesterId: string;
  requesterRole: string;
}): Promise<{ bytes: Buffer; type: ProofPhotoMimeType }> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true, status: true },
  });
  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (requesterRole !== 'ADMIN' && order.userId !== requesterId) {
    throw new Error('ORDER_NOT_OWNED');
  }
  if (requesterRole !== 'ADMIN' && order.status !== 'PENDING_PAYMENT') {
    throw new Error('ORDER_NOT_PENDING_PAYMENT');
  }

  const manualSettings = await loadManualPaymentSettings();
  if (!manualSettings.qris) {
    throw new Error('QRIS_IMAGE_NOT_FOUND');
  }
  const file = await readPaymentQrisFile(manualSettings.qris.fileName);
  if (!file) {
    throw new Error('QRIS_IMAGE_NOT_FOUND');
  }
  return file;
}

// ---- Unggah bukti pembayaran manual (POST /orders/:id/payment/proof) ----
export async function submitManualPaymentProof({
  orderId,
  userId,
  fileType,
  fileBytes,
}: {
  orderId: string;
  userId: string;
  fileType: ProofPhotoMimeType;
  fileBytes: Uint8Array;
}) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      payment: {
        select: {
          id: true,
          status: true,
          expiredAt: true,
        },
      },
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
  if (!order.payment) {
    throw new Error('PAYMENT_NOT_FOUND');
  }

  const now = new Date();
  if (order.payment.status !== 'PENDING') {
    throw new Error('PAYMENT_NOT_ACCEPTING_PROOF');
  }
  if (order.payment.expiredAt && order.payment.expiredAt.getTime() < now.getTime()) {
    throw new Error('PAYMENT_EXPIRED');
  }

  const paymentId = order.payment.id;
  const savedFileName = await savePaymentProofFile(fileType, fileBytes);

  try {
    const proof = await db.$transaction(async (tx) => {
      const freshOrder = await tx.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });
      if (!freshOrder || freshOrder.status !== 'PENDING_PAYMENT') {
        throw new Error('ORDER_NOT_PENDING_PAYMENT');
      }

      // Conditional update: hanya satu unggahan bukti bersamaan yang berhasil
      // memindahkan status PENDING -> AWAITING_VERIFICATION.
      const claimed = await tx.payment.updateMany({
        where: {
          id: paymentId,
          orderId: order.id,
          status: 'PENDING',
          OR: [{ expiredAt: null }, { expiredAt: { gte: now } }],
        },
        data: {
          status: 'AWAITING_VERIFICATION',
        },
      });
      if (claimed.count !== 1) {
        throw new Error('PAYMENT_NOT_ACCEPTING_PROOF');
      }

      const createdProof = await tx.paymentProof.create({
        data: {
          paymentId,
          filePath: savedFileName,
          uploadedAt: now,
          reviewStatus: 'PENDING_REVIEW',
        },
      });

      await statusLog(tx, {
        userId,
        entityType: 'Payment',
        entityId: paymentId,
        oldStatus: 'PENDING',
        newStatus: 'AWAITING_VERIFICATION',
      });

      return createdProof;
    });

    return {
      paymentId,
      orderId: order.id,
      status: 'AWAITING_VERIFICATION' as const,
      proofId: proof.id,
      uploadedAt: proof.uploadedAt.toISOString(),
      reviewStatus: proof.reviewStatus,
    };
  } catch (err) {
    await deletePaymentProofFile(savedFileName);
    throw err;
  }
}

// ---- Baca file bukti pembayaran (GET /orders/:id/payment/proof — ADMIN atau pemilik order) ----
export async function readOrderPaymentProofImage({
  orderId,
  requesterId,
  requesterRole,
}: {
  orderId: string;
  requesterId: string;
  requesterRole: string;
}): Promise<{ bytes: Buffer; type: ProofPhotoMimeType }> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      payment: {
        select: {
          id: true,
          paymentProofs: {
            orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { filePath: true },
          },
        },
      },
    },
  });

  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (requesterRole !== 'ADMIN' && order.userId !== requesterId) {
    throw new Error('ORDER_NOT_OWNED');
  }
  const latestProof = order.payment?.paymentProofs[0];
  if (!latestProof) {
    throw new Error('PROOF_NOT_FOUND');
  }
  const file = await readPaymentProofFile(latestProof.filePath);
  if (!file) {
    throw new Error('PROOF_NOT_FOUND');
  }
  return file;
}

// ---- Generate nomor nota INV/YYYY/MM/NNNNNN dari sequence (dengan row lock) ----
async function generateInvoiceNo(tx: Prisma.TransactionClient): Promise<string> {
  // Advisory lock transaksi-level mencegah race condition saat dua pembayaran
  // bersamaan menghasilkan nomor nota yang sama. Otomatis dilepas saat commit/rollback.
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, INVOICE_SEQUENCE_KEY);

  const locked = await tx.$queryRawUnsafe<
    Array<{ key: string; value: unknown }>
  >(`SELECT * FROM settings WHERE key = $1 FOR UPDATE`, INVOICE_SEQUENCE_KEY);

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  let lastNumber = 0;
  const existing = locked[0];
  if (existing) {
    const parsed = InvoiceSequenceValueSchema.safeParse(existing.value);
    if (parsed.success && parsed.data.year === year && parsed.data.month === month) {
      lastNumber = parsed.data.lastNumber;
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

export interface WebhookEventRecordInput {
  eventId: string;
  eventType: string;
  rawPayload: unknown;
}

// ---- Tandai lunas + terbit nota dalam SATU transaksi DB (P-07) ----
// Dipakai bersama oleh:
// 1. Webhook / rekonsiliasi gateway (jalur lama, dari status PENDING)
// 2. Konfirmasi manual oleh ADMIN (manualConfirmation, dari status AWAITING_VERIFICATION)
export async function markPaidAndIssueInvoice({
  paymentId,
  providerRef,
  paidAt,
  webhookEvent,
  manualConfirmation,
}: {
  paymentId: string;
  providerRef: string;
  paidAt?: Date;
  webhookEvent?: WebhookEventRecordInput;
  manualConfirmation?: { adminId: string };
}) {
  return await db.$transaction(async (tx) => {
    // Kunci baris payment agar pemanggilan konkuren untuk order/payment yang sama diserialisasi.
    await tx.$executeRawUnsafe(`SELECT id FROM payments WHERE id = $1 FOR UPDATE`, paymentId);

    if (webhookEvent) {
      const existingEvt = await tx.paymentEvent.findUnique({
        where: { eventId: webhookEvent.eventId },
        select: { id: true },
      });
      if (existingEvt) {
        const currentPayment = await tx.payment.findUnique({
          where: { id: paymentId },
          include: { order: true, invoice: true },
        });
        return {
          payment: currentPayment,
          order: currentPayment?.order ?? null,
          invoice: currentPayment?.invoice ?? null,
          alreadyPaid: currentPayment?.status === 'PAID',
          duplicate: true,
          anomaly: false,
        };
      }
    }

    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { order: true, invoice: true },
    });
    if (!payment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    const order = payment.order;
    if (!order) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (manualConfirmation) {
      if (order.status !== 'PENDING_PAYMENT') {
        throw new Error('ORDER_NOT_PENDING_PAYMENT');
      }
      if (payment.status !== 'AWAITING_VERIFICATION') {
        throw new Error('PAYMENT_NOT_AWAITING_VERIFICATION');
      }

      const effectivePaidAt = paidAt ?? new Date();

      // Conditional update: konfirmasi bersamaan hanya satu yang berhasil.
      const claimedPayment = await tx.payment.updateMany({
        where: { id: paymentId, status: 'AWAITING_VERIFICATION' },
        data: {
          status: 'PAID',
          paidAt: effectivePaidAt,
          providerRef,
        },
      });
      if (claimedPayment.count !== 1) {
        throw new Error('PAYMENT_NOT_AWAITING_VERIFICATION');
      }

      const claimedOrder = await tx.order.updateMany({
        where: { id: order.id, status: 'PENDING_PAYMENT' },
        data: { status: 'PAID' },
      });
      if (claimedOrder.count !== 1) {
        throw new Error('ORDER_NOT_PENDING_PAYMENT');
      }

      await tx.paymentProof.updateMany({
        where: { paymentId, reviewStatus: 'PENDING_REVIEW' },
        data: {
          reviewStatus: 'APPROVED',
          reviewedById: manualConfirmation.adminId,
          reviewedAt: effectivePaidAt,
        },
      });

      const updatedPayment = await tx.payment.findUnique({ where: { id: paymentId } });
      const updatedOrder = await tx.order.findUnique({ where: { id: order.id } });
      if (!updatedPayment || !updatedOrder) {
        throw new Error('PAYMENT_NOT_FOUND');
      }

      const invoiceNo = await generateInvoiceNo(tx);
      const invoice = await tx.invoice.create({
        data: {
          orderId: order.id,
          invoiceNo,
          amount: updatedPayment.amount,
          pdfPath: null,
          signedUrl: null,
          issuedAt: effectivePaidAt,
        },
      });

      await statusLog(tx, {
        userId: manualConfirmation.adminId,
        entityType: 'Payment',
        entityId: paymentId,
        oldStatus: 'AWAITING_VERIFICATION',
        newStatus: 'PAID',
      });
      await statusLog(tx, {
        userId: manualConfirmation.adminId,
        entityType: 'Order',
        entityId: order.id,
        oldStatus: 'PENDING_PAYMENT',
        newStatus: 'PAID',
      });
      await tx.auditLog.create({
        data: {
          userId: manualConfirmation.adminId,
          action: 'PAYMENT_CONFIRM',
          entityType: 'Payment',
          entityId: paymentId,
          oldValues: {
            paymentStatus: 'AWAITING_VERIFICATION',
            orderStatus: 'PENDING_PAYMENT',
          },
          newValues: {
            orderId: order.id,
            paymentStatus: 'PAID',
            orderStatus: 'PAID',
            invoiceNo,
            amount: updatedPayment.amount,
            uniqueCode: updatedPayment.uniqueCode,
          },
        },
      });

      return {
        payment: updatedPayment,
        order: updatedOrder,
        invoice,
        alreadyPaid: false,
        duplicate: false,
        anomaly: false,
      };
    }

    if (payment.status === 'PAID' && order.status === 'PAID') {
      // Idempotensi jalur webhook/reconcile: sudah lunas, tidak buat nota baru.
      if (webhookEvent) {
        await tx.paymentEvent.create({
          data: {
            eventId: webhookEvent.eventId,
            paymentId,
            eventType: `${webhookEvent.eventType}.already_paid`,
            rawPayload: toInputJsonValue(webhookEvent.rawPayload),
          },
        });
      }
      return {
        payment,
        order,
        invoice: payment.invoice,
        alreadyPaid: true,
        duplicate: false,
        anomaly: false,
      };
    }

    if (payment.providerRef !== providerRef) {
      throw new Error('PROVIDER_REF_MISMATCH');
    }

    // Jalur webhook/reconcile: hanya boleh mengubah ke PAID bila payment PENDING dan order PENDING_PAYMENT.
    // Jika order sudah CANCELLED/EXPIRED (atau status lain), jangan ubah order/payment/orderDay.
    if (payment.status !== 'PENDING' || order.status !== 'PENDING_PAYMENT') {
      console.warn(
        JSON.stringify({
          event: 'PAYMENT_LATE_WEBHOOK_ANOMALY',
          orderId: order.id,
          paymentId: payment.id,
          orderStatus: order.status,
          paymentStatus: payment.status,
        }),
      );
      if (webhookEvent) {
        await tx.paymentEvent.create({
          data: {
            eventId: webhookEvent.eventId,
            paymentId,
            eventType: `${webhookEvent.eventType}.late_anomaly`,
            rawPayload: toInputJsonValue(webhookEvent.rawPayload),
          },
        });
      }
      return {
        payment,
        order,
        invoice: payment.invoice,
        alreadyPaid: false,
        duplicate: false,
        anomaly: true,
      };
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

    if (webhookEvent) {
      await tx.paymentEvent.create({
        data: {
          eventId: webhookEvent.eventId,
          paymentId,
          eventType: webhookEvent.eventType,
          rawPayload: toInputJsonValue(webhookEvent.rawPayload),
        },
      });
    }

    return {
      payment: updatedPayment,
      order: updatedOrder,
      invoice,
      alreadyPaid: false,
      duplicate: false,
      anomaly: false,
    };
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

// ---- Buat file PDF nota dan tautkan ke baris invoice (dipakai webhook & konfirmasi manual) ----
export async function generateAndAttachOrderInvoicePdf({
  orderId,
  paymentId,
  invoice,
}: {
  orderId: string;
  paymentId: string;
  invoice: { id: string; invoiceNo: string; amount: number; issuedAt: Date };
}) {
  const [order, payment, orderDays] = await Promise.all([
    db.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true, user: { select: { email: true } } },
    }),
    db.payment.findUnique({
      where: { id: paymentId },
      select: { method: true, paidAt: true },
    }),
    db.orderDay.findMany({
      where: { orderId },
      orderBy: { dayOfWeek: 'asc' },
    }),
  ]);

  const items: Array<{ label: string; amount: number }> = orderDays.map((od) => ({
    label: `Hari ${od.dayOfWeek} ${od.mealSlot}${od.quantity > 1 ? ` x ${od.quantity}` : ''}`,
    amount: od.dayPrice * od.quantity,
  }));
  const deliveryTotal = orderDays.reduce((sum, od) => sum + od.deliveryFee, 0);
  if (deliveryTotal > 0) {
    items.push({ label: 'Ongkir', amount: deliveryTotal });
  }

  await generateInvoicePdf({
    invoiceId: invoice.id,
    invoiceNo: invoice.invoiceNo,
    issuedAt: invoice.issuedAt,
    orderId,
    method: payment?.method ?? '-',
    amount: invoice.amount,
    paidAt: payment?.paidAt ?? null,
    customerName: order?.user?.email ?? order?.userId ?? '-',
    customerAddress: '-',
    items,
  });
  const { url: signedUrl } = makeSignedUrl(invoice.id);
  await attachInvoicePdf({
    invoiceId: invoice.id,
    pdfPath: `storage/invoices/${invoice.id}.pdf`,
    signedUrl,
  });
}

// ---- Konfirmasi pembayaran manual oleh ADMIN (POST /admin/orders/:id/payment/confirm) ----
export async function confirmManualPayment({
  orderId,
  adminId,
}: {
  orderId: string;
  adminId: string;
}) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      payment: {
        select: { id: true, providerRef: true },
      },
    },
  });
  if (!order) {
    throw new Error('ORDER_NOT_FOUND');
  }
  if (order.status !== 'PENDING_PAYMENT') {
    throw new Error('ORDER_NOT_PENDING_PAYMENT');
  }
  if (!order.payment) {
    throw new Error('PAYMENT_NOT_FOUND');
  }

  const providerRef = order.payment.providerRef ?? `manual_${order.payment.id}`;
  const paidAt = new Date();

  const result = await markPaidAndIssueInvoice({
    paymentId: order.payment.id,
    providerRef,
    paidAt,
    manualConfirmation: { adminId },
  });

  if (!result.invoice || !result.payment) {
    throw new Error('INVOICE_CREATION_FAILED');
  }

  await generateAndAttachOrderInvoicePdf({
    orderId: order.id,
    paymentId: result.payment.id,
    invoice: result.invoice,
  });

  return {
    orderId: order.id,
    paymentId: result.payment.id,
    orderStatus: 'PAID' as const,
    paymentStatus: 'PAID' as const,
    invoiceNo: result.invoice.invoiceNo,
    paidAt: (result.payment.paidAt ?? paidAt).toISOString(),
  };
}

// ---- Tolak bukti pembayaran manual oleh ADMIN (POST /admin/orders/:id/payment/reject) ----
export async function rejectManualPayment({
  orderId,
  adminId,
  reason,
}: {
  orderId: string;
  adminId: string;
  reason: string;
}) {
  const cleanReason = sanitizeRejectionReason(reason);
  if (!cleanReason) {
    throw new Error('REJECTION_REASON_REQUIRED');
  }

  return await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        payment: { select: { id: true } },
      },
    });
    if (!order) {
      throw new Error('ORDER_NOT_FOUND');
    }
    if (order.status !== 'PENDING_PAYMENT') {
      throw new Error('ORDER_NOT_PENDING_PAYMENT');
    }
    if (!order.payment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }

    await tx.$executeRawUnsafe(
      `SELECT id FROM payments WHERE id = $1 FOR UPDATE`,
      order.payment.id,
    );

    const lockedPayment = await tx.payment.findUnique({
      where: { id: order.payment.id },
      include: { order: { select: { id: true, status: true } } },
    });
    if (!lockedPayment) {
      throw new Error('PAYMENT_NOT_FOUND');
    }
    if (lockedPayment.order.status !== 'PENDING_PAYMENT') {
      throw new Error('ORDER_NOT_PENDING_PAYMENT');
    }
    if (lockedPayment.status !== 'AWAITING_VERIFICATION') {
      throw new Error('PAYMENT_NOT_AWAITING_VERIFICATION');
    }

    const now = new Date();
    const extendedExpiredAt = new Date(
      now.getTime() + MANUAL_REJECTION_EXTENSION_HOURS * 60 * 60 * 1000,
    );

    const claimed = await tx.payment.updateMany({
      where: { id: lockedPayment.id, status: 'AWAITING_VERIFICATION' },
      data: {
        status: 'PENDING',
        expiredAt: extendedExpiredAt,
      },
    });
    if (claimed.count !== 1) {
      throw new Error('PAYMENT_NOT_AWAITING_VERIFICATION');
    }

    await tx.paymentProof.updateMany({
      where: { paymentId: lockedPayment.id, reviewStatus: 'PENDING_REVIEW' },
      data: {
        reviewStatus: 'REJECTED',
        rejectionReason: cleanReason,
        reviewedById: adminId,
        reviewedAt: now,
      },
    });

    await statusLog(tx, {
      userId: adminId,
      entityType: 'Payment',
      entityId: lockedPayment.id,
      oldStatus: 'AWAITING_VERIFICATION',
      newStatus: 'PENDING',
    });

    await tx.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYMENT_REJECT',
        entityType: 'Payment',
        entityId: lockedPayment.id,
        oldValues: {
          paymentStatus: 'AWAITING_VERIFICATION',
        },
        newValues: {
          orderId: order.id,
          paymentStatus: 'PENDING',
          rejectionReason: cleanReason,
          expiredAt: extendedExpiredAt.toISOString(),
        },
      },
    });

    return {
      orderId: order.id,
      paymentId: lockedPayment.id,
      paymentStatus: 'PENDING' as const,
      rejectionReason: cleanReason,
      expiredAt: extendedExpiredAt.toISOString(),
    };
  });
}

// ---- Job kedaluwarsa: hanya PENDING yang melewati expiredAt → EXPIRED ----
// Pembayaran AWAITING_VERIFICATION dilewati agar tidak kedaluwarsa saat menunggu tinjauan admin.
export async function expireOverduePayments() {
  const now = new Date();
  const overdue = await db.payment.findMany({
    where: { status: 'PENDING', expiredAt: { lt: now } },
    include: { order: true },
  });
  const results: Array<{ paymentId: string; orderId: string }> = [];
  for (const p of overdue) {
    let expiredThisRow = false;
    await db.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: p.id, status: 'PENDING', expiredAt: { lt: now } },
        data: { status: 'EXPIRED' },
      });
      if (updated.count === 0) return;

      expiredThisRow = true;

      if (p.order && p.order.status === 'PENDING_PAYMENT') {
        const orderUpdated = await tx.order.updateMany({
          where: { id: p.order.id, status: 'PENDING_PAYMENT' },
          data: { status: 'EXPIRED' },
        });
        if (orderUpdated.count > 0) {
          await tx.orderDay.updateMany({
            where: { orderId: p.order.id, status: 'SCHEDULED' },
            data: { status: 'CANCELLED' },
          });
          await statusLog(tx, {
            userId: null,
            entityType: 'Order',
            entityId: p.order.id,
            oldStatus: 'PENDING_PAYMENT',
            newStatus: 'EXPIRED',
          });
        }
      }
      await statusLog(tx, {
        userId: null,
        entityType: 'Payment',
        entityId: p.id,
        oldStatus: 'PENDING',
        newStatus: 'EXPIRED',
      });
    });
    if (expiredThisRow) {
      results.push({ paymentId: p.id, orderId: p.orderId });
    }
  }
  return results;
}

const DEFAULT_UNPAID_ORDER_EXPIRY_HOURS = 2;

// ---- Job kedaluwarsa pesanan belum dibayar (tanpa Payment atau melewati batas waktu) ----
// Order dengan payment berstatus AWAITING_VERIFICATION dilewati dan tidak pernah dibatalkan timer.
// Bila payment berstatus PENDING memiliki expiredAt (mis. diperpanjang +2 jam setelah ditolak admin),
// batas kedaluwarsa mengikuti expiredAt tersebut, bukan order.createdAt.
export async function expireUnpaidOrders(expiryHours = DEFAULT_UNPAID_ORDER_EXPIRY_HOURS) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - expiryHours * 60 * 60 * 1000);
  const overdueOrders = await db.order.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      OR: [
        {
          payment: null,
          createdAt: { lt: cutoff },
        },
        {
          payment: {
            status: 'PENDING',
            OR: [
              { expiredAt: { lt: now } },
              { expiredAt: null, createdAt: { lt: cutoff } },
            ],
          },
        },
      ],
    },
    include: { payment: true },
  });

  const results: Array<{ orderId: string }> = [];
  for (const order of overdueOrders) {
    let expiredThisOrder = false;
    await db.$transaction(async (tx) => {
      const currentPayment = await tx.payment.findUnique({
        where: { orderId: order.id },
      });

      if (currentPayment) {
        if (currentPayment.status !== 'PENDING') {
          return;
        }
        const paymentOverdue =
          currentPayment.expiredAt !== null
            ? currentPayment.expiredAt.getTime() < now.getTime()
            : currentPayment.createdAt.getTime() < cutoff.getTime();
        if (!paymentOverdue) {
          return;
        }

        const payClaimed = await tx.payment.updateMany({
          where: { id: currentPayment.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
        if (payClaimed.count === 0) {
          return;
        }

        await statusLog(tx, {
          userId: null,
          entityType: 'Payment',
          entityId: currentPayment.id,
          oldStatus: 'PENDING',
          newStatus: 'EXPIRED',
        });
      } else if (order.createdAt.getTime() >= cutoff.getTime()) {
        return;
      }

      const updated = await tx.order.updateMany({
        where: { id: order.id, status: 'PENDING_PAYMENT' },
        data: { status: 'EXPIRED' },
      });
      if (updated.count === 0) return;

      expiredThisOrder = true;

      await tx.orderDay.updateMany({
        where: { orderId: order.id, status: 'SCHEDULED' },
        data: { status: 'CANCELLED' },
      });

      await statusLog(tx, {
        userId: null,
        entityType: 'Order',
        entityId: order.id,
        oldStatus: 'PENDING_PAYMENT',
        newStatus: 'EXPIRED',
      });
    });
    if (expiredThisOrder) {
      results.push({ orderId: order.id });
    }
  }
  return results;
}

// ---- Rekonsiliasi: tanya status ke gateway untuk PENDING mendekati kedaluwarsa ----
// Mode manual tidak memiliki gateway eksternal dan pembayaran AWAITING_VERIFICATION selalu dilewati.
export async function reconcilePendingPayments() {
  const provider = getPaymentProvider();
  if (provider.name === 'manual') {
    return [];
  }

  const soon = new Date(Date.now() + 60 * 60 * 1000); // 1 jam ke depan
  const pending = await db.payment.findMany({
    where: { status: 'PENDING', expiredAt: { lte: soon } },
    include: { order: true },
  });
  const results: Array<{ providerRef: string; gatewayStatus: string; action: string }> = [];
  for (const p of pending) {
    const isManualRow =
      typeof p.metadata === 'object' &&
      p.metadata !== null &&
      'provider' in p.metadata &&
      p.metadata.provider === 'manual';
    if (isManualRow) {
      continue;
    }

    if (!p.providerRef) {
      console.warn(`Peringatan: pembayaran ${p.id} dilewati pada rekonsiliasi karena providerRef kosong`);
      results.push({ providerRef: '', gatewayStatus: 'SKIPPED', action: 'skipped' });
      continue;
    }
    const gw = await provider.getStatus(p.providerRef);
    if (gw.status === 'PAID') {
      const paidRes = await markPaidAndIssueInvoice({
        paymentId: p.id,
        providerRef: p.providerRef,
        paidAt: gw.paidAt,
      });
      results.push({
        providerRef: p.providerRef,
        gatewayStatus: 'PAID',
        action: paidRes.anomaly ? 'anomaly_skipped' : 'marked_paid',
      });
    } else if (gw.status === 'EXPIRED' || gw.status === 'FAILED') {
      let updatedThisRow = false;
      await db.$transaction(async (tx) => {
        const payUpdated = await tx.payment.updateMany({
          where: { id: p.id, status: 'PENDING' },
          data: { status: gw.status },
        });
        if (payUpdated.count === 0) return;

        updatedThisRow = true;

        await statusLog(tx, {
          userId: null,
          entityType: 'Payment',
          entityId: p.id,
          oldStatus: 'PENDING',
          newStatus: gw.status,
        });
        if (gw.status === 'EXPIRED' && p.order && p.order.status === 'PENDING_PAYMENT') {
          const ordUpdated = await tx.order.updateMany({
            where: { id: p.order.id, status: 'PENDING_PAYMENT' },
            data: { status: 'EXPIRED' },
          });
          if (ordUpdated.count > 0) {
            await statusLog(tx, {
              userId: null,
              entityType: 'Order',
              entityId: p.order.id,
              oldStatus: p.order.status,
              newStatus: 'EXPIRED',
            });
          }
        }
      });
      results.push({
        providerRef: p.providerRef,
        gatewayStatus: gw.status,
        action: updatedThisRow ? 'updated' : 'no_change',
      });
    } else {
      results.push({ providerRef: p.providerRef, gatewayStatus: gw.status, action: 'no_change' });
    }
  }
  return results;
}

export { generateInvoiceNo };
export type { PaymentProvider };
