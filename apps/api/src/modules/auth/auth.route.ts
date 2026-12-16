import { randomUUID } from 'node:crypto';
import { createRoute, z } from '@hono/zod-openapi';
import {
  AuthRegisterSchema,
  AuthLoginSchema,
  AuthGoogleSchema,
  AuthRefreshSchema,
  AuthLogoutSchema,
  UserProfileUpdateSchema,
  TokenResponseSchema,
  UserResponseSchema,
} from '@lokala/shared';
import { hashPassword, verifyPassword, signAccessToken, signRefreshToken, verifyRefreshToken } from '../../lib/auth';
import { db } from '../../lib/db';
import { getGoogleOAuthVerifier } from '../../lib/google-oauth';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { rateLimit, defaultKeyGenerator, loginKeyGenerator } from '../../lib/rate-limit';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

export const MAX_ACTIVE_SESSIONS_PER_USER = 10;
export const REUSE_GRACE_WINDOW_MS = 10_000;

export const AuthTokenWithUserResponseSchema = TokenResponseSchema.extend({
  user: UserResponseSchema,
});

export const AuthLogoutResponseSchema = z.object({
  message: z.string(),
});

export const AdminCheckResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    role: z.string(),
    isActive: z.boolean(),
  }),
});

const userSelectWithAddressCount = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  name: true,
  birthDate: true,
  gender: true,
  phone: true,
  _count: { select: { addresses: true } },
} as const;

type SelectedUserWithAddressCount = {
  id: string;
  email: string;
  role: 'ADMIN' | 'CHEF' | 'COURIER' | 'USER';
  isActive: boolean;
  createdAt: Date;
  name: string | null;
  birthDate: Date | null;
  gender: 'MALE' | 'FEMALE' | null;
  phone: string | null;
  _count: { addresses: number };
};

function serializeUserResponse(user: SelectedUserWithAddressCount) {
  const profileCompleted = Boolean(
    user.name && user.birthDate && user.gender && user.phone,
  );
  return UserResponseSchema.parse({
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    name: user.name,
    birthDate: user.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
    gender: user.gender,
    phone: user.phone,
    profileCompleted,
    hasAddress: user._count.addresses > 0,
  });
}

async function issueSessionTokens(user: { id: string; email: string; role: string }) {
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
  return { accessToken, refreshToken, accessTokenExpiresIn: expiresIn };
}

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const registerRoute = createRoute({
  method: 'post',
  path: '/register',
  tags: ['Auth'],
  summary: 'Registrasi akun user baru',
  middleware: [rateLimit({ windowMs: 60_000, max: 5, keyGenerator: defaultKeyGenerator })] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AuthRegisterSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Akun berhasil dibuat',
      content: {
        'application/json': {
          schema: AuthTokenWithUserResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    409: jsonErrorResponse('Email sudah terdaftar'),
    429: jsonErrorResponse('Terlalu banyak percobaan registrasi'),
  },
});

// ---- POST /auth/register (publik, buat role USER) ----
app.openapi(registerRoute, async (c) => {
  const input = c.req.valid('json');

  const existing = await db.user.findUnique({ where: { email: input.email } });
  if (existing) {
    return c.json({ error: { code: 'CONFLICT', message: 'Email sudah terdaftar' } }, 409);
  }

  const passwordHash = await hashPassword(input.password);
  const user = await db.user.create({
    data: { email: input.email, passwordHash, role: 'USER' },
    select: userSelectWithAddressCount,
  });

  const tokens = await issueSessionTokens(user);

  return c.json(
    {
      user: serializeUserResponse(user),
      ...tokens,
    },
    201,
  );
});

const loginRoute = createRoute({
  method: 'post',
  path: '/login',
  tags: ['Auth'],
  summary: 'Login dengan email dan password',
  middleware: [rateLimit({ windowMs: 60_000, max: 5, keyGenerator: loginKeyGenerator })] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AuthLoginSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Login berhasil',
      content: {
        'application/json': {
          schema: AuthTokenWithUserResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Email/password salah atau akun tidak aktif'),
    429: jsonErrorResponse('Terlalu banyak percobaan login'),
  },
});

// ---- POST /auth/login (publik, rate limit) ----
app.openapi(loginRoute, async (c) => {
  const input = c.req.valid('json');

  const user = await db.user.findUnique({
    where: { email: input.email },
    select: { ...userSelectWithAddressCount, passwordHash: true },
  });
  if (!user || !user.passwordHash || !(await verifyPassword(user.passwordHash, input.password))) {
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

  const tokens = await issueSessionTokens(user);

  return c.json(
    {
      user: serializeUserResponse(user),
      ...tokens,
    },
    200,
  );
});

const googleAuthRoute = createRoute({
  method: 'post',
  path: '/auth/google',
  tags: ['Auth'],
  summary: 'Masuk atau daftar pelanggan menggunakan Google OAuth ID Token',
  middleware: [rateLimit({ windowMs: 60_000, max: 15 })] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AuthGoogleSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Autentikasi Google berhasil',
      content: {
        'application/json': {
          schema: AuthTokenWithUserResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Token Google tidak valid atau akun tidak aktif'),
    403: jsonErrorResponse('Akun operasional harus masuk dengan email dan password'),
    429: jsonErrorResponse('Terlalu banyak percobaan login'),
  },
});

// ---- POST /auth/google (publik, khusus role USER) ----
app.openapi(googleAuthRoute, async (c) => {
  const input = c.req.valid('json');
  const identity = await getGoogleOAuthVerifier().verifyIdToken(input.idToken);
  if (!identity || !identity.emailVerified) {
    return c.json(
      {
        error: {
          code: 'UNAUTHORIZED',
          message: 'Token Google tidak valid atau email belum terverifikasi',
        },
      },
      401,
    );
  }

  let user = await db.user.findUnique({
    where: { googleId: identity.sub },
    select: userSelectWithAddressCount,
  });

  if (!user) {
    const byEmail = await db.user.findUnique({
      where: { email: identity.email },
      select: userSelectWithAddressCount,
    });

    if (byEmail) {
      if (byEmail.role !== 'USER') {
        return c.json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'Akun operasional harus masuk menggunakan email dan password',
            },
          },
          403,
        );
      }
      // Auto-link existing USER account by verified Google email.
      user = await db.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: identity.sub,
          ...(byEmail.name === null && identity.name ? { name: identity.name } : {}),
        },
        select: userSelectWithAddressCount,
      });
    } else {
      user = await db.user.create({
        data: {
          email: identity.email,
          googleId: identity.sub,
          name: identity.name,
          role: 'USER',
          isActive: true,
        },
        select: userSelectWithAddressCount,
      });
    }
  }

  if (user.role !== 'USER') {
    return c.json(
      {
        error: {
          code: 'FORBIDDEN',
          message: 'Akun operasional harus masuk menggunakan email dan password',
        },
      },
      403,
    );
  }

  if (!user.isActive) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Akun tidak aktif' } },
      401,
    );
  }

  const tokens = await issueSessionTokens(user);

  return c.json(
    {
      user: serializeUserResponse(user),
      ...tokens,
    },
    200,
  );
});

const refreshRoute = createRoute({
  method: 'post',
  path: '/refresh',
  tags: ['Auth'],
  summary: 'Rotasi refresh token',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AuthRefreshSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Token berhasil diperbarui',
      content: {
        'application/json': {
          schema: TokenResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Refresh token tidak valid, kedaluwarsa, atau dicabut'),
  },
});

// ---- POST /auth/refresh (rotasi token) ----
app.openapi(refreshRoute, async (c) => {
  const input = c.req.valid('json');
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

  return c.json(
    {
      accessToken,
      refreshToken: newRefreshToken,
      accessTokenExpiresIn: expiresIn,
    },
    200,
  );
});

const logoutRoute = createRoute({
  method: 'post',
  path: '/logout',
  tags: ['Auth'],
  summary: 'Logout dan cabut refresh token sesi saat ini',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AuthLogoutSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Berhasil keluar',
      content: {
        'application/json': {
          schema: AuthLogoutResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
  },
});

// ---- POST /auth/logout ----
app.openapi(logoutRoute, async (c) => {
  const input = c.req.valid('json');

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

const meRoute = createRoute({
  method: 'get',
  path: '/me',
  tags: ['Auth'],
  summary: 'Profil user saat ini',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'Profil user',
      content: {
        'application/json': {
          schema: UserResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
  },
});

// ---- GET /me (butuh autentikasi) ----
app.openapi(meRoute, async (c) => {
  const { id } = c.get('user');
  const user = await db.user.findUnique({
    where: { id },
    select: userSelectWithAddressCount,
  });
  if (!user) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Pengguna tidak ditemukan' } },
      401,
    );
  }
  return c.json(serializeUserResponse(user), 200);
});

const updateProfileRoute = createRoute({
  method: 'patch',
  path: '/me/profile',
  tags: ['Auth'],
  summary: 'Lengkapi atau perbarui data diri pelanggan',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UserProfileUpdateSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Profil pelanggan berhasil diperbarui',
      content: {
        'application/json': {
          schema: UserResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- PATCH /me/profile (USER: simpan data diri wajib) ----
app.openapi(updateProfileRoute, async (c) => {
  const { id } = c.get('user');
  const input = c.req.valid('json');
  const user = await db.user.update({
    where: { id },
    data: {
      name: input.name,
      birthDate: new Date(`${input.birthDate}T00:00:00.000Z`),
      gender: input.gender,
      phone: input.phone,
    },
    select: userSelectWithAddressCount,
  });
  return c.json(serializeUserResponse(user), 200);
});

const adminCheckRoute = createRoute({
  method: 'get',
  path: '/admin-check',
  tags: ['Auth'],
  summary: 'Cek akses admin (pengujian)',
  description: 'Endpoint pengujian untuk verifikasi autentikasi dan peran ADMIN.',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Akses admin terverifikasi',
      content: {
        'application/json': {
          schema: AdminCheckResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /auth/admin-check (autentikasi + role ADMIN; endpoint pengujian RBAC) ----
app.openapi(adminCheckRoute, async (c) => {
  const user = c.get('user');
  return c.json(
    { ok: true, message: 'Akses admin terverifikasi', user },
    200,
  );
});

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

