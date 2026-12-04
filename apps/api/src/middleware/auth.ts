import { MiddlewareHandler } from 'hono';
import { verifyAccessToken } from '../lib/auth';
import { db } from '../lib/db';

export type AuthUser = {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
};

export type AuthVariables = {
  user: AuthUser;
};

export function errorJson(
  code: string,
  message: string,
  status: number,
): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const requireAuth: MiddlewareHandler<{ Variables: AuthVariables }> =
  async (c, next) => {
    const auth = c.req.header('authorization');
    if (!auth || !auth.startsWith('Bearer ')) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Token akses diperlukan' } },
        401,
      );
    }

    const token = auth.slice(7).trim();
    const payload = await verifyAccessToken(token);
    if (!payload) {
      return c.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Token akses tidak valid atau kedaluwarsa',
          },
        },
        401,
      );
    }

    const user = await db.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) {
      return c.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Pengguna tidak aktif atau tidak ditemukan',
          },
        },
        401,
      );
    }

    c.set('user', {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    });
    await next();
  };

export const requireRole = (
  ...roles: string[]
): MiddlewareHandler<{ Variables: AuthVariables }> => {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Autentikasi diperlukan' } },
        401,
      );
    }
    if (!roles.includes(user.role)) {
      return c.json(
        { error: { code: 'FORBIDDEN', message: 'Akses ditolak untuk peran ini' } },
        403,
      );
    }
    await next();
  };
};
