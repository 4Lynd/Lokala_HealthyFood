// ManualPaymentProvider — pure manual payment without external gateway.
// Supports QRIS (static QRIS DANA Bisnis uploaded by admin) and BANK_TRANSFER
// (bank account configured by admin), verified manually by admin after user uploads proof.
import { randomBytes } from 'node:crypto';
import type {
  GatewayStatus,
  PaymentProvider,
  PaymentProviderResult,
  QrisResult,
  VerifiedWebhookEvent,
  VirtualAccountResult,
} from '../payment-provider';

export class ManualPaymentProvider implements PaymentProvider {
  name = 'manual' as const;

  async createQris(
    orderId: string,
    _amount: number,
    expiresAt: Date,
  ): Promise<QrisResult> {
    const suffix = randomBytes(6).toString('hex');
    const providerRef = `manual_qris_${orderId}_${suffix}`;
    return {
      providerRef,
      qrString: '',
      expiredAt: expiresAt,
    };
  }

  async createBankTransfer(
    orderId: string,
    _amount: number,
    expiresAt: Date,
  ): Promise<PaymentProviderResult> {
    const suffix = randomBytes(6).toString('hex');
    const providerRef = `manual_bt_${orderId}_${suffix}`;
    return {
      providerRef,
      expiredAt: expiresAt,
    };
  }

  async createVirtualAccount(): Promise<VirtualAccountResult> {
    throw new Error('METHOD_NOT_SUPPORTED');
  }

  async getStatus(): Promise<GatewayStatus> {
    return { status: 'PENDING' };
  }

  async verifyWebhook(): Promise<VerifiedWebhookEvent | null> {
    return null;
  }
}
