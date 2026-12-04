import argon2 from 'argon2';
import { type JWTPayload, SignJWT, jwtVerify } from 'jose';

const ACCESS_SECRET = new TextEncoder().encode(process.env.JWT_ACCESS_SECRET ?? '');
const REFRESH_SECRET = new TextEncoder().encode(process.env.JWT_REFRESH_SECRET ?? '');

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
    sub: user.id,
    email: user.email,
    role: user.role,
    type: 'access',
  } as unknown as JWTPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TTL_SECONDS)
    .sign(ACCESS_SECRET);
  return { token, expiresIn: ACCESS_TTL_SECONDS };
}

export async function signRefreshToken(user: {
  id: string;
  email: string;
  role: string;
}): Promise<{ token: string; expiresIn: number }> {
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    sub: user.id,
    email: user.email,
    role: user.role,
    type: 'refresh',
  } as unknown as JWTPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(now)
    .setExpirationTime(now + REFRESH_TTL_SECONDS)
    .sign(REFRESH_SECRET);
  return { token, expiresIn: REFRESH_TTL_SECONDS };
}

export async function verifyAccessToken(token: string): Promise<JwtPayload | null> {
  return verifyJwt(token, ACCESS_SECRET, 'access');
}

export async function verifyRefreshToken(token: string): Promise<JwtPayload | null> {
  return verifyJwt(token, REFRESH_SECRET, 'refresh');
}

async function verifyJwt(
  token: string,
  secret: Uint8Array,
  type: 'access' | 'refresh',
): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { clockTolerance: 0 });
    if (payload.type !== type) return null;
    return payload as unknown as JwtPayload;
  } catch {
    return null;
  }
}
