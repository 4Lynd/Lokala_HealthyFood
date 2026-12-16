// Payment / Invoice Zod schemas (M5).
// Source of truth: docs/PRD.md §6 (pembayaran), P-03 (total dari server),
// P-09 (uang integer rupiah, tidak ada float), P-07 (nomor nota INV/YYYY/MM/NNNNNN),
// P-11 (PDF nota di server, unduh lewat signed URL).
// Semua nilai nominal = integer rupiah; waktu disimpan UTC.
import { z } from 'zod';

export const PaymentMethodEnum = z.enum(['QRIS', 'VA', 'BANK_TRANSFER']);

export const PaymentStatusSchema = z.enum([
  'PENDING',
  'AWAITING_VERIFICATION',
  'PAID',
  'EXPIRED',
  'FAILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
]);

export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const PaymentProofStatusSchema = z.enum([
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
]);

export type PaymentProofStatus = z.infer<typeof PaymentProofStatusSchema>;

export const BankTransferDestinationSchema = z.object({
  bankName: z.string(),
  accountNumber: z.string(),
  accountHolderName: z.string(),
});

export type BankTransferDestination = z.infer<typeof BankTransferDestinationSchema>;

export const PaymentProofSummarySchema = z.object({
  id: z.string(),
  uploadedAt: z.string().datetime(),
  reviewStatus: PaymentProofStatusSchema,
  rejectionReason: z.string().nullable(),
  reviewedById: z.string().nullable(),
  reviewedAt: z.string().datetime().nullable(),
});

export type PaymentProofSummary = z.infer<typeof PaymentProofSummarySchema>;

export const PayRequestSchema = z.object({
  method: PaymentMethodEnum,
  // VA opsional: nama bank (mis. 'bca', 'bni', 'mandiri'). Wajib jika method VA di mode mock.
  bank: z.string().min(1, { message: 'Bank wajib diisi untuk VA' }).optional().nullable(),
});

export const PayResponseSchema = z.object({
  paymentId: z.string(),
  method: PaymentMethodEnum,
  status: PaymentStatusSchema,
  amount: z.number().int().positive(),
  uniqueCode: z.number().int().min(100).max(999).nullable(),
  payableAmount: z.number().int().positive(),
  providerRef: z.string(),
  qrString: z.string().nullable(),
  vaNumber: z.string().nullable(),
  qrisImageUrl: z.string().nullable(),
  bankTransfer: BankTransferDestinationSchema.nullable(),
  expiredAt: z.string().datetime(),
});

export type PayRequestInput = z.infer<typeof PayRequestSchema>;
export type PayResponse = z.infer<typeof PayResponseSchema>;

export const PaymentInstructionResponseSchema = z.object({
  paymentId: z.string(),
  orderId: z.string(),
  method: PaymentMethodEnum,
  status: PaymentStatusSchema,
  amount: z.number().int().positive(),
  uniqueCode: z.number().int().min(100).max(999).nullable(),
  payableAmount: z.number().int().positive(),
  providerRef: z.string().nullable(),
  qrString: z.string().nullable(),
  vaNumber: z.string().nullable(),
  qrisImageUrl: z.string().nullable(),
  bankTransfer: BankTransferDestinationSchema.nullable(),
  expiredAt: z.string().datetime().nullable(),
  paidAt: z.string().datetime().nullable(),
  hasProof: z.boolean(),
  proofImageUrl: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  latestProof: PaymentProofSummarySchema.nullable(),
});

export type PaymentInstructionResponse = z.infer<typeof PaymentInstructionResponseSchema>;

export const PaymentProofUploadResponseSchema = z.object({
  paymentId: z.string(),
  orderId: z.string(),
  status: PaymentStatusSchema,
  proofId: z.string(),
  uploadedAt: z.string().datetime(),
  reviewStatus: PaymentProofStatusSchema,
});

export type PaymentProofUploadResponse = z.infer<typeof PaymentProofUploadResponseSchema>;

export const AdminPaymentConfirmResponseSchema = z.object({
  orderId: z.string(),
  paymentId: z.string(),
  orderStatus: z.literal('PAID'),
  paymentStatus: z.literal('PAID'),
  invoiceNo: z.string(),
  paidAt: z.string().datetime(),
});

export type AdminPaymentConfirmResponse = z.infer<typeof AdminPaymentConfirmResponseSchema>;

export const AdminPaymentRejectBodySchema = z.object({
  reason: z
    .string({ required_error: 'Alasan penolakan wajib diisi' })
    .trim()
    .min(1, { message: 'Alasan penolakan wajib diisi' })
    .max(500, { message: 'Alasan penolakan maksimal 500 karakter' }),
});

export type AdminPaymentRejectBody = z.infer<typeof AdminPaymentRejectBodySchema>;

export const AdminPaymentRejectResponseSchema = z.object({
  orderId: z.string(),
  paymentId: z.string(),
  paymentStatus: z.literal('PENDING'),
  rejectionReason: z.string(),
  expiredAt: z.string().datetime(),
});

export type AdminPaymentRejectResponse = z.infer<typeof AdminPaymentRejectResponseSchema>;

export const InvoiceResponseSchema = z.object({
  id: z.string(),
  invoiceNo: z.string(), // INV/YYYY/MM/NNNNNN
  amount: z.number().int(),
  pdfPath: z.string().nullable(),
  signedUrl: z.string().nullable(),
  issuedAt: z.string().datetime(),
});

export type InvoiceResponse = z.infer<typeof InvoiceResponseSchema>;

// ---- Refund / pembatalan per hari (M6) ----
// Source of truth: docs/PRD.md §7 (refund dikelola admin),
// R-01 (ajukan per hari sebelum batas), R-03 (alur REQUESTED→APPROVED/REJECTED→PROCESSING→REFUNDED/FAILED),
// R-04 (nominal dari server, tidak melebihi dana dibayar, row lock),
// R-06 (idempotency_key unik), R-07 (nota RFD/YYYY/MM/NNNNNN),
// R-09 (audit log setiap aksi).

export const RefundStatusEnum = z.enum([
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'REFUNDED',
  'FAILED',
]);

export const RefundActionEnum = z.enum(['APPROVE', 'REJECT', 'PROCESS']);

export const CancelDayRequestSchema = z.object({
  // Alasan pembatalan dari user (opsional, teks bebas, di-sanitasi di lapisan atas).
  reason: z.string().max(500, { message: 'Alasan maksimal 500 karakter' }).optional().nullable(),
});

export type CancelDayRequestInput = z.infer<typeof CancelDayRequestSchema>;

export const RefundActionSchema = z.object({
  refundId: z.string().min(1, { message: 'ID refund wajib diisi' }),
  action: RefundActionEnum,
  // Catatan admin (opsional).
  adminNote: z.string().max(500, { message: 'Catatan maksimal 500 karakter' }).optional().nullable(),
  // Nomor referensi manual wajib untuk aksi PROCESS (jalan manual, R-03).
  referenceNumber: z.string().min(1, { message: 'Nomor referensi wajib diisi untuk proses manual' }).optional().nullable(),
  // Alasan penolakan wajib untuk aksi REJECT.
  rejectionReason: z.string().min(1, { message: 'Alasan penolakan wajib diisi' }).optional().nullable(),
});

export type RefundActionInput = z.infer<typeof RefundActionSchema>;

export const RefundResponseSchema = z.object({
  id: z.string(),
  status: RefundStatusEnum,
  amount: z.number().int(),
  rfdNo: z.string().nullable(),
  gatewayRef: z.string().nullable(),
  processedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export type RefundResponse = z.infer<typeof RefundResponseSchema>;