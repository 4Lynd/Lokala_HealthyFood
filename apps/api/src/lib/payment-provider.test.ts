import { describe, it, expect, vi } from 'vitest';
import { getPaymentProvider } from './payment-provider';

describe('getPaymentProvider (production guard)', () => {
  it('mock provider ditolak saat NODE_ENV=production', () => {
    vi.stubEnv('PAYMENT_PROVIDER', 'mock');
    vi.stubEnv('NODE_ENV', 'production');
    try {
      expect(() => getPaymentProvider()).toThrow(
        'Mock payment provider tidak diizinkan di produksi',
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('mock provider diizinkan di development (default)', () => {
    vi.stubEnv('PAYMENT_PROVIDER', 'mock');
    vi.stubEnv('NODE_ENV', 'development');
    try {
      const provider = getPaymentProvider();
      expect(provider.name).toBe('mock');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
