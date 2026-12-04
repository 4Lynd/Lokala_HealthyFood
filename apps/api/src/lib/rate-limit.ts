import { Context, MiddlewareHandler } from 'hono';

interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  keyGenerator?: (c: Context) => string;
}

export function rateLimit(opts: RateLimitOptions = {}): MiddlewareHandler {
  const windowMs = opts.windowMs ?? 60_000; // 1 menit
  const max = opts.max ?? 5; // 5 percobaan per window
  const keyGenerator = opts.keyGenerator ?? defaultKeyGenerator;

  const stores = new Map<string, { count: number; resetAt: number }>();

  return async (c, next) => {
    const key = keyGenerator(c);
    const now = Date.now();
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
    c.header(
      'X-RateLimit-Remaining',
      String(Math.max(0, max - record.count)),
    );
    await next();
  };
}

function defaultKeyGenerator(c: Context): string {
  return (
    c.req.header('x-rate-limit-key') ||
    c.req.header('x-forwarded-for') ||
    'unknown'
  );
}
