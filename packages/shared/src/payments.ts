// Payment / Invoice Zod schemas (M5).
// Source of truth: docs/PRD.md §6 (pembayaran), P-03 (total dari server),
// P-09 (uang integer rupiah, tidak ada float), P-07 (nomor nota INV/YYYY/MM/NNNNNN),
// P-11 (PDF nota di server, unduh lewat signed URL).
// Semua nilai nominal = integer rupiah; waktu disimpan UTC.
import { z } from 'zod';

export const PaymentMethodEnum = z.enum(['QRIS', 'VA']);

export const PayRequestSchema = z.object({
  method: PaymentMethodEnum,
  // VA opsional: nama bank (mis. 'bca', 'bni', 'mandiri'). Wajib jika method VA.
  bank: z.string().min(1, { message: 'Bank wajib diisi untuk VA' }).optional().nullable(),
});

export const PayResponseSchema = z.object({
  paymentId: z.string(),
  method: PaymentMethodEnum,
  amount: z.number().int().positive(),
  providerRef: z.string(),
  qrString: z.string().nullable(),
  vaNumber: z.string().nullable(),
  expiredAt: z.string().datetime(),
});

export type PayRequestInput = z.infer<typeof PayRequestSchema>;
export type PayResponse = z.infer<typeof PayResponseSchema>;

export const InvoiceResponseSchema = z.object({
  id: z.string(),
  invoiceNo: z.string(), // INV/YYYY/MM/NNNNNN
  amount: z.number().int(),
  pdfPath: z.string().nullable(),
  signedUrl: z.string().nullable(),
  issuedAt: z.string().datetime(),
});

export type InvoiceResponse = z.infer<typeof InvoiceResponseSchema>;