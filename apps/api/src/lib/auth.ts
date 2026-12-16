import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { resolveSecret } from './secrets';

const ACCESS_SECRET = new TextEncoder().encode(
  resolveSecret('JWT_ACCESS_SECRET', 'dev-jwt-access-secret-not-for-production'),
);
const REFRESH_SECRET = new TextEncoder().encode(
  resolveSecret('JWT_REFRESH_SECRET', 'dev-jwt-refresh-secret-not-for-production'),
);

// Access token: 15 menit (PRD §9).
export const ACCESS_TTL_SECONDS = 15 * 60;
// Refresh token: 7 hari (ASUMSI; PRD hanya menentukan access 15 menit).
export const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface JwtPayload {
  sub: string; // user id
  email: string;
  role: string;
  type: 'access' | 'refresh';
}

export interface RefreshJwtPayload extends JwtPayload {
  type: 'refresh';
  jti: string;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export async function signAccessToken(user: {
  id: string;
  email: string;
  role: string;
}): Promise<{ token: string; expiresIn: number }> {
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    email: user.email,
    role: user.role,
    type: 'access',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TTL_SECONDS)
    .sign(ACCESS_SECRET);
  return { token, expiresIn: ACCESS_TTL_SECONDS };
}

export async function signRefreshToken(user: {
  id: string;
  email: string;
  role: string;
  jti: string;
}): Promise<{ token: string; expiresIn: number }> {
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    email: user.email,
    role: user.role,
    type: 'refresh',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setJti(user.jti)
    .setIssuedAt(now)
    .setExpirationTime(now + REFRESH_TTL_SECONDS)
    .sign(REFRESH_SECRET);
  return { token, expiresIn: REFRESH_TTL_SECONDS };
}

export async function verifyAccessToken(token: string): Promise<JwtPayload | null> {
  return verifyJwt(token, ACCESS_SECRET, 'access');
}

export async function verifyRefreshToken(token: string): Promise<RefreshJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, REFRESH_SECRET, { clockTolerance: 0 });
    if (
      payload.type !== 'refresh' ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string' ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      type: 'refresh',
      jti: payload.jti,
    };
  } catch {
    return null;
  }
}

async function verifyJwt(
  token: string,
  secret: Uint8Array,
  type: 'access' | 'refresh',
): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { clockTolerance: 0 });
    if (
      payload.type !== type ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      type,
    };
  } catch {
    return null;
  }
}
