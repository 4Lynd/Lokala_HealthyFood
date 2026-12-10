import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { UserResponseSchema } from '@lokala/shared';
import { getPostAuthRedirectPath } from '@/lib/api-client';

const OAUTH_STATE_COOKIE = 'lokala_oauth_state';
const REFRESH_COOKIE_NAME = 'lokala_rt';
const REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const GoogleTokenResponseSchema = z.object({
  id_token: z.string().min(1),
});

const UpstreamAuthResponseSchema = z.object({
  user: UserResponseSchema,
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresIn: z.number(),
});

function resolvePublicOrigin(request: NextRequest): string {
  const host =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    request.nextUrl.host;
  const proto =
    request.headers.get('x-forwarded-proto') ??
    request.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

function redirectWithClearedState(url: URL): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth/google',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0,
  });
  return res;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = resolvePublicOrigin(request);
  const errorParam = request.nextUrl.searchParams.get('error');
  if (errorParam) {
    return redirectWithClearedState(new URL('/login?googleError=cancelled', origin));
  }

  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithClearedState(new URL('/login?googleError=invalid_state', origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectWithClearedState(new URL('/login?googleError=not_configured', origin));
  }

  const redirectUri = `${origin}/api/auth/google/callback`;
  let idToken: string;
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
      cache: 'no-store',
    });

    if (!tokenRes.ok) {
      return redirectWithClearedState(new URL('/login?googleError=token_exchange', origin));
    }

    const parsedToken = GoogleTokenResponseSchema.safeParse(await tokenRes.json());
    if (!parsedToken.success) {
      return redirectWithClearedState(new URL('/login?googleError=token_exchange', origin));
    }
    idToken = parsedToken.data.id_token;
  } catch {
    return redirectWithClearedState(new URL('/login?googleError=token_exchange', origin));
  }

  const apiBase = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    headers['X-Forwarded-For'] = forwardedFor;
  }

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(`${apiBase}/api/v1/auth/google`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    });
  } catch {
    return redirectWithClearedState(new URL('/login?googleError=api_unreachable', origin));
  }

  if (upstreamRes.status === 403) {
    return redirectWithClearedState(new URL('/login?googleError=operational_account', origin));
  }
  if (!upstreamRes.ok) {
    return redirectWithClearedState(new URL('/login?googleError=failed', origin));
  }

  const parsedAuth = UpstreamAuthResponseSchema.safeParse(await upstreamRes.json());
  if (!parsedAuth.success) {
    return redirectWithClearedState(new URL('/login?googleError=failed', origin));
  }

  const targetPath = getPostAuthRedirectPath(parsedAuth.data.user);
  const response = redirectWithClearedState(new URL(targetPath, origin));
  response.cookies.set({
    name: REFRESH_COOKIE_NAME,
    value: parsedAuth.data.refreshToken,
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure: process.env.NODE_ENV === 'production',
    maxAge: REFRESH_MAX_AGE_SECONDS,
  });
  return response;
}
