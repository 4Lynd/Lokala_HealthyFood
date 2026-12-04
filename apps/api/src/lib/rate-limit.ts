import type { Context, MiddlewareHandler } from 'hono';

type KeyGenerator = (c: Context) => string | Promise<string>;

interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  keyGenerator?: KeyGenerator;
}

interface Entry {
  count: number;
  resetAt: number;
}

/**
 * IP pemanggil. X-Forwarded-For hanya dipercaya jika TRUST_PROXY=true
 * (aktifkan hanya di server produksi di belakang proxy tepercaya).
 * Dengan satu proxy tepercaya, IP asli adalah entri paling kanan,
 * karena entri kiri bisa dipalsukan client. Cek dokumentasi hosting yang dipakai.
 */
export function getClientIp(c: Context): string {
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = c.req.header('x-forwarded-for');
    if (forwarded) {
      const parts = forwarded.split(',').map((p) => p.trim()).filter(Boolean);
      const last = parts[parts.length - 1];
      if (last) return last;
    }
  }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress ?? 'unknown';
}

/** Header override HANYA dibaca saat NODE_ENV === 'test'. */
function testOverrideKey(c: Context): string | undefined {
  if (process.env.NODE_ENV !== 'test') return undefined;
  return c.req.header('x-rate-limit-key') || undefined;
}

export function defaultKeyGenerator(c: Context): string {
  return testOverrideKey(c) ?? getClientIp(c);
}

/** Kunci login = IP + email yang dicoba, supaya satu email tidak mengunci email lain. */
export async function loginKeyGenerator(c: Context): Promise<string> {
  const override = testOverrideKey(c);
  if (override) return override;

  let email = '';
  try {
    const body = (await c.req.json()) as { email?: unknown };
    if (typeof body.email === 'string') {
      email = body.email.trim().toLowerCase().slice(0, 254);
    }
  } catch {
    // Body tidak valid: pakai IP saja, validasi ditangani handler.
  }
  return `${getClientIp(c)}|${email}`;
}

export function rateLimit(opts: RateLimitOptions = {}): MiddlewareHandler {
  const windowMs = opts.windowMs ?? 60_000; // 1 menit
  const max = opts.max ?? 5; // 5 percobaan per window
  const keyGenerator = opts.keyGenerator ?? defaultKeyGenerator;

  const stores = new Map<string, Entry>();

  return async (c, next) => {
    const key = await keyGenerator(c);
    const now = Date.now();

    // Bersihkan entri kedaluwarsa agar memori tidak membengkak.
    if (stores.size > 10_000) {
      for (const [k, v] of stores) {
        if (now > v.resetAt) stores.delete(k);
      }
    }

    let record = stores.get(key);

    if (!record || now > record.resetAt) {
      record = { count: 1, resetAt: now + windowMs };
      stores.set(key, record);
    } else {
      record.count += 1;
      if (record.count > max) {
        c.header('Retry-After', Math.ceil((record.resetAt - now) / 1000).toString());
        return c.json(
          {
            error: {
              code: 'RATE_LIMITED',
              message: 'Terlalu banyak percobaan, coba lagi nanti',
            },
          },
          429,
        );
      }
    }

    c.header('X-RateLimit-Limit', String(max));
    c.header('X-RateLimit-Remaining', String(Math.max(0, max - record.count)));
    await next();
  };
}