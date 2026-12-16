// MockPaymentProvider (M5) — development dan test only.
// Tidak memanggil gateway asli. Semua status disimpan di memori per proses.
// Signature webhook: HMAC-SHA256(rawBody, PAYMENT_WEBHOOK_SECRET) dalam header x-signature (hex).
import { createHmac, timingSafeEqual } from 'node:crypto';


const DEFAULT_SECRET = 'mock-webhook-secret-change-me';

function getWebhookSecret(): string {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_WEBHOOK_SECRET wajib diisi di produksi');
  }
  return DEFAULT_SECRET;
}

// Status pembayaran di memori: key = providerRef
interface MockPaymentRecord {
  providerRef: string;
  orderId: string;
  amount: number;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED';
  paidAt?: Date;
  expiredAt: Date;
  qrString?: string;
  vaNumber?: string;
}

const store = new Map<string, MockPaymentRecord>();

// Hook uji (hanya dipakai dari test, tidak terlewat ke handler API).
export const mockPaymentHook = {
  setPaid(providerRef: string): void {
    const rec = store.get(providerRef);
    if (rec && rec.status === 'PENDING') {
      rec.status = 'PAID';
      rec.paidAt = new Date();
    }
  },
  setExpired(providerRef: string): void {
    const rec = store.get(providerRef);
    if (rec && rec.status === 'PENDING') {
      rec.status = 'EXPIRED';
    }
  },
  clear(): void {
    store.clear();
  },
};



function hmacHex(body: string | Buffer): string {
  return createHmac('sha256', getWebhookSecret()).update(body).digest('hex');
}

function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export class MockPaymentProvider {
  name = 'mock' as const;

  async createQris(
    orderId: string,
    amount: number,
    expiresAt: Date,
  ): Promise<{ providerRef: string; qrString: string; expiredAt: Date }> {
    const providerRef = `mock_qris_${orderId}_${Date.now()}`;
    const qrString = `QRIS://mock/${providerRef}?amount=${amount}`;
    store.set(providerRef, {
      providerRef,
      orderId,
      amount,
      status: 'PENDING',
      expiredAt: expiresAt,
      qrString,
    });
    return { providerRef, qrString, expiredAt: expiresAt };
  }

  async createVirtualAccount(
    orderId: string,
    amount: number,
    bank: string,
    expiresAt: Date,
  ): Promise<{ providerRef: string; vaNumber: string; expiredAt: Date }> {
    const providerRef = `mock_va_${orderId}_${Date.now()}`;
    const vaNumber = `8123456${String(Date.now()).slice(-6)}`;
    store.set(providerRef, {
      providerRef,
      orderId,
      amount,
      status: 'PENDING',
      expiredAt: expiresAt,
      vaNumber,
    });
    return { providerRef, vaNumber, expiredAt: expiresAt };
  }

  async createBankTransfer(): Promise<{ providerRef: string; expiredAt: Date }> {
    throw new Error('METHOD_NOT_SUPPORTED');
  }

  async getStatus(providerRef: string): Promise<{
    status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED';
    paidAt?: Date;
  }> {
    const rec = store.get(providerRef);
    if (!rec) {
      return { status: 'FAILED' };
    }
    return { status: rec.status, paidAt: rec.paidAt };
  }

  async verifyWebhook(
    signature: string | null,
    rawBody: string | Buffer,
  ): Promise<{ eventId: string; eventType: string; orderId: string; amount: number; status: 'PAID' | 'EXPIRED' | 'FAILED'; providerRef?: string; paidAt?: Date; rawPayload: unknown } | null> {
    if (!signature) return null;
    const expected = hmacHex(rawBody);
    if (!constantTimeCompare(signature, expected)) return null;

    let payload: unknown;
    try {
      payload = JSON.parse(typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'));
    } catch {
      return null;
    }

    const obj = payload as Record<string, unknown>;
    const eventId = String(obj.event_id ?? '');
    const eventType = String(obj.event_type ?? '');
    const orderId = String(obj.order_id ?? '');
    const amount = typeof obj.amount === 'number' ? obj.amount : Number(obj.amount ?? 0);
    const status = obj.status === 'PAID' ? 'PAID' : obj.status === 'EXPIRED' ? 'EXPIRED' : 'FAILED';
    const providerRef = obj.provider_ref ? String(obj.provider_ref) : undefined;
    const paidAt = obj.paid_at ? new Date(String(obj.paid_at)) : undefined;

    if (!eventId || !orderId) return null;

    return {
      eventId,
      eventType,
      orderId,
      amount,
      status,
      ...(providerRef ? { providerRef } : {}),
      ...(paidAt ? { paidAt } : {}),
      rawPayload: obj,
    };
  }
}