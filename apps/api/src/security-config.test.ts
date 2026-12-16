import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveSecret } from './lib/secrets';

const VALID_SECRET_32 = 'a'.repeat(32);

describe('Security configuration guards', () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
    INVOICE_SIGNED_URL_SECRET: process.env.INVOICE_SIGNED_URL_SECRET,
  };

  afterEach(() => {
    process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.JWT_ACCESS_SECRET === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalEnv.JWT_ACCESS_SECRET;
    }
    if (originalEnv.JWT_REFRESH_SECRET === undefined) {
      delete process.env.JWT_REFRESH_SECRET;
    } else {
      process.env.JWT_REFRESH_SECRET = originalEnv.JWT_REFRESH_SECRET;
    }
    if (originalEnv.INVOICE_SIGNED_URL_SECRET === undefined) {
      delete process.env.INVOICE_SIGNED_URL_SECRET;
    } else {
      process.env.INVOICE_SIGNED_URL_SECRET = originalEnv.INVOICE_SIGNED_URL_SECRET;
    }
    vi.resetModules();
  });

  describe('resolveSecret fail-fast di production (Kritis #2)', () => {
    it('gagal jika secret kosong, < 32 karakter, atau bernilai default/CHANGE_ME di production', () => {
      process.env.NODE_ENV = 'production';

      delete process.env.JWT_ACCESS_SECRET;
      expect(() => resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toThrow();

      process.env.JWT_ACCESS_SECRET = '   ';
      expect(() => resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toThrow();

      process.env.JWT_ACCESS_SECRET = 'short-secret-under-32-chars';
      expect(() => resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toThrow();

      process.env.JWT_ACCESS_SECRET = 'secret-CHANGE_ME-with-at-least-32-chars!!';
      expect(() => resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toThrow();

      process.env.JWT_ACCESS_SECRET = 'invoice-signed-url-secret-change-me';
      expect(() => resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toThrow();
    });

    it('menerima secret >= 32 karakter yang bukan default di production', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = VALID_SECRET_32;
      expect(resolveSecret('JWT_ACCESS_SECRET', 'dev-dummy-secret')).toBe(VALID_SECRET_32);
    });

    it('memakai dummy fallback non-kosong di dev/test bila env kosong', () => {
      process.env.NODE_ENV = 'test';
      delete process.env.INVOICE_SIGNED_URL_SECRET;
      const resolved = resolveSecret(
        'INVOICE_SIGNED_URL_SECRET',
        'dev-invoice-signed-url-secret-not-for-production',
      );
      expect(resolved).toBe('dev-invoice-signed-url-secret-not-for-production');
      expect(resolved.length).toBeGreaterThan(0);
    });

    it('auth.ts dan invoice.ts fail-fast saat diimpor di production dengan secret tidak valid', async () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = '';
      process.env.JWT_REFRESH_SECRET = VALID_SECRET_32;
      process.env.INVOICE_SIGNED_URL_SECRET = 'invoice-signed-url-secret-change-me';

      vi.resetModules();
      await expect(import('./lib/auth')).rejects.toThrow();

      vi.resetModules();
      await expect(import('./modules/payments/invoice')).rejects.toThrow();
    });
  });

  describe('/openapi.json & Security Headers (Sedang #8 & #9)', () => {
    it('menonaktifkan /openapi.json dan mengaktifkan HSTS hanya di production', async () => {
      process.env.NODE_ENV = 'test';
      vi.resetModules();
      const devMod = await import('./index');

      const devOpenApi = await devMod.app.fetch(new Request('http://localhost/openapi.json'));
      expect(devOpenApi.status).toBe(200);

      const devHealth = await devMod.app.fetch(new Request('http://localhost/health'));
      expect(devHealth.status).toBe(200);
      expect(devHealth.headers.get('x-content-type-options')).toBe('nosniff');
      expect(devHealth.headers.get('x-frame-options')).toBe('DENY');
      expect(devHealth.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(devHealth.headers.get('strict-transport-security')).toBeNull();
      expect(devHealth.headers.get('access-control-allow-origin')).toBeNull();

      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = VALID_SECRET_32;
      process.env.JWT_REFRESH_SECRET = VALID_SECRET_32;
      process.env.INVOICE_SIGNED_URL_SECRET = VALID_SECRET_32;
      vi.resetModules();
      const prodMod = await import('./index');

      const prodOpenApi = await prodMod.app.fetch(new Request('http://localhost/openapi.json'));
      expect(prodOpenApi.status).toBe(404);

      const prodHealth = await prodMod.app.fetch(new Request('http://localhost/health'));
      expect(prodHealth.status).toBe(200);
      expect(prodHealth.headers.get('x-content-type-options')).toBe('nosniff');
      expect(prodHealth.headers.get('x-frame-options')).toBe('DENY');
      expect(prodHealth.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(prodHealth.headers.get('strict-transport-security')).toBe(
        'max-age=31536000; includeSubDomains',
      );
      expect(prodHealth.headers.get('access-control-allow-origin')).toBeNull();
    });
  });
});
