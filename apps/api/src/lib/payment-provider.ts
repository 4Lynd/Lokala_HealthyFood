// PaymentProvider interface + factory (M5).
// Source of truth: docs/PRD.md §6 P-01 (semuanya lewat interface),
// P-05 (lunas hanya dari webhook terverifikasi), P-09 (integer rupiah).
// Implementasi asli (Midtrans/Xendit) ditambahkan nanti sebagai adapter;
// untuk development dan test pakai MockPaymentProvider.
import { z } from 'zod';
import { ManualPaymentProvider } from './payment-providers/manual-payment-provider';
import { MockPaymentProvider } from './payment-providers/mock-payment-provider';

export const PaymentProviderName = z.enum(['mock', 'manual']);
export type PaymentProviderName = z.infer<typeof PaymentProviderName>;

export interface PaymentProviderResult {
  providerRef: string;
  expiredAt: Date;
}

export interface QrisResult extends PaymentProviderResult {
  qrString: string;
}

export interface VirtualAccountResult extends PaymentProviderResult {
  vaNumber: string;
}

export interface GatewayStatus {
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED';
  paidAt?: Date;
}

// Hasil parse webhook yang sudah diverifikasi signature-nya.
export interface VerifiedWebhookEvent {
  eventId: string;
  eventType: string; // 'payment.paid' | 'payment.expired' | dll.
  orderId: string;
  amount: number; // rupiah, integer
  status: 'PAID' | 'EXPIRED' | 'FAILED';
  providerRef?: string;
  paidAt?: Date;
  rawPayload: unknown;
}

export interface PaymentProvider {
  name: PaymentProviderName;
  createQris(
    orderId: string,
    amount: number, // rupiah, integer
    expiresAt: Date,
  ): Promise<QrisResult>;
  createVirtualAccount(
    orderId: string,
    amount: number, // rupiah, integer
    bank: string,
    expiresAt: Date,
  ): Promise<VirtualAccountResult>;
  createBankTransfer(
    orderId: string,
    amount: number, // rupiah, integer
    expiresAt: Date,
  ): Promise<PaymentProviderResult>;
  getStatus(providerRef: string): Promise<GatewayStatus>;
  verifyWebhook(
    signature: string | null,
    rawBody: string | Buffer,
  ): Promise<VerifiedWebhookEvent | null>;
}

export function getPaymentProvider(): PaymentProvider {
  const raw = process.env.PAYMENT_PROVIDER ?? 'mock';
  const parsed = PaymentProviderName.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Payment provider tidak didukung: ${raw || '(tidak diatur)'}`);
  }
  if (parsed.data === 'mock') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Mock payment provider tidak diizinkan di produksi');
    }
    return new MockPaymentProvider();
  }
  return new ManualPaymentProvider();
}