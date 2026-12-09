import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  AuthRegisterSchema,
  AuthLoginSchema,
  AuthRefreshSchema,
  AuthLogoutSchema,
  UserResponseSchema,
} from '@lokala/shared';
import { hashPassword, verifyPassword, signAccessToken, signRefreshToken, verifyRefreshToken } from '../../lib/auth';
import { db } from '../../lib/db';
import { rateLimit, loginKeyGenerator } from '../../lib/rate-limit';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

export const MAX_ACTIVE_SESSIONS_PER_USER = 10;
export const REUSE_GRACE_WINDOW_MS = 10_000;

const app = new Hono<{ Variables: AuthVariables }>();

// Helper validasi body dengan Zod; mengembalikan hasilnya agar rute menanggapi
// konsisten dengan format { error: { code, message } }.
function validateBody<T>(
  schema: z.ZodType<T>,
  body: unknown,
): { ok: true; data: T } | { ok: false; message: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return {
      ok: false,
      message: result.error.issues[0]?.message ?? 'Input tidak valid',
    };
  }
  return { ok: true, data: result.data };
}

app.onError((err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

async function parseJson(c: { req: { json: () => unknown } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}



// ---- POST /auth/register (publik, buat role USER) ----
app.post('/register', async (c) => {
  const validation = validateBody(AuthRegisterSchema, await parseJson(c));
  if (!validation.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.message } },
      400,
    );
  }
  const input = validation.data;

  const existing = await db.user.findUnique({ where: { email: input.email } });
  if (existing) {
    return c.json({ error: { code: 'CONFLICT', message: 'Email sudah terdaftar' } }, 409);
  }

  const passwordHash = await hashPassword(input.password);
  const user = await db.user.create({
    data: { email: input.email, passwordHash, role: 'USER' },
    select: { id: true, email: true, role: true, isActive: true, createdAt: true },
  });

  const { token: accessToken, expiresIn } = await signAccessToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });
  const { token: refreshToken } = await issueRefreshToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });

  return c.json(
    {
      user: UserResponseSchema.parse({ ...user, createdAt: user.createdAt.toISOString() }),
      accessToken,
      refreshToken,
      accessTokenExpiresIn: expiresIn,
    },
    201,
  );
});

// ---- POST /auth/login (publik, rate limit) ----
app.post(
  '/login',
  rateLimit({ windowMs: 60_000, max: 5, keyGenerator: loginKeyGenerator }),
  async (c) => {
    const validation = validateBody(AuthLoginSchema, await parseJson(c));
  if (!validation.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.message } },
      400,
    );
  }
  const input = validation.data;

    const user = await db.user.findUnique({ where: { email: input.email } });
    if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Email atau password salah' } },
        401,
      );
    }
    if (!user.isActive) {
      return c.json(
        { error: { code: 'UNAUTHORIZED', message: 'Akun tidak aktif' } },
        401,
      );
    }

    const { token: accessToken, expiresIn } = await signAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    const { token: refreshToken, jti } = await issueRefreshToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    await enforceMaxActiveSessions(user.id, jti);

    return c.json({
      user: UserResponseSchema.parse({ ...user, createdAt: user.createdAt.toISOString() }),
      accessToken,
      refreshToken,
      accessTokenExpiresIn: expiresIn,
    });
  },
);
// ---- POST /auth/refresh (rotasi token) ----
app.post('/refresh', async (c) => {
  const validation = validateBody(AuthRefreshSchema, await parseJson(c));
  if (!validation.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.message } },
      400,
    );
  }
  const input = validation.data;
  const refreshToken = input.refreshToken;

  const payload = await verifyRefreshToken(refreshToken);
  if (!payload) {
    return c.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Refresh token tidak valid atau kedaluwarsa',
        },
      },
      401,
    );
  }

  const stored = await db.refreshToken.findUnique({
    where: { id: payload.jti },
  });
  const nowMs = Date.now();
  if (
    !stored ||
    stored.userId !== payload.sub ||
    stored.expiresAt.getTime() <= nowMs ||
    !(await verifyPassword(stored.tokenHash, refreshToken))
  ) {
    return c.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Refresh token tidak valid atau dicabut',
        },
      },
      401,
    );
  }

  if (stored.revokedAt !== null) {
    const elapsedMs = nowMs - stored.revokedAt.getTime();
    if (elapsedMs >= REUSE_GRACE_WINDOW_MS) {
      await revokeActiveRefreshTokens(payload.sub);
    }
    return c.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Refresh token tidak valid atau dicabut',
        },
      },
      401,
    );
  }

  const revoked = await db.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count === 0) {
    return c.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Refresh token tidak valid atau dicabut',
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

  const { token: accessToken, expiresIn } = await signAccessToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });
  const { token: newRefreshToken } = await issueRefreshToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });

  return c.json({
    accessToken,
    refreshToken: newRefreshToken,
    accessTokenExpiresIn: expiresIn,
  });
});

// ---- POST /auth/logout ----
app.post('/logout', async (c) => {
  const validation = validateBody(AuthLogoutSchema, await parseJson(c));
  if (!validation.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.message } },
      400,
    );
  }
  const input = validation.data;

  const payload = await verifyRefreshToken(input.refreshToken);
  if (payload) {
    const stored = await db.refreshToken.findUnique({
      where: { id: payload.jti },
    });
    if (
      stored &&
      stored.userId === payload.sub &&
      stored.expiresAt.getTime() > Date.now() &&
      stored.revokedAt === null &&
      (await verifyPassword(stored.tokenHash, input.refreshToken))
    ) {
      await db.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  return c.json({ message: 'Berhasil keluar' }, 200);
});

// ---- GET /me (butuh autentikasi) ----
app.get('/me', requireAuth, async (c) => {
  const { id } = c.get('user');
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, isActive: true, createdAt: true },
  });
  if (!user) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Pengguna tidak ditemukan' } },
      401,
    );
  }
  return c.json(
    UserResponseSchema.parse({ ...user, createdAt: user.createdAt.toISOString() }),
    200,
  );
});

// ---- GET /auth/admin-check (autentikasi + role ADMIN; verifikasi RBAC) ----
app.get(
  '/admin-check',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const user = c.get('user') as {
      id: string;
      email: string;
      role: string;
      isActive: boolean;
    };
    return c.json(
      { ok: true, message: 'Akses admin terverifikasi', user },
      200,
    );
  },
);

async function issueRefreshToken(user: {
  id: string;
  email: string;
  role: string;
}): Promise<{ token: string; jti: string; expiresIn: number }> {
  const jti = randomUUID();
  const { token, expiresIn } = await signRefreshToken({
    id: user.id,
    email: user.email,
    role: user.role,
    jti,
  });
  const tokenHash = await hashPassword(token);
  const expiresAt = new Date(Date.now() + expiresIn * 1000);
  await db.refreshToken.create({
    data: { id: jti, userId: user.id, tokenHash, expiresAt },
  });
  return { token, jti, expiresIn };
}

async function enforceMaxActiveSessions(
  userId: string,
  keepTokenId: string,
): Promise<void> {
  const now = new Date();
  const overflow = await db.refreshToken.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
      id: { not: keepTokenId },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: MAX_ACTIVE_SESSIONS_PER_USER - 1,
    select: { id: true },
  });
  if (overflow.length > 0) {
    await db.refreshToken.updateMany({
      where: { id: { in: overflow.map((t) => t.id) }, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}

async function revokeActiveRefreshTokens(userId: string): Promise<void> {
  await db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export default app;
export { app };

