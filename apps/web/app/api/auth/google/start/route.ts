import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

const OAUTH_STATE_COOKIE = 'lokala_oauth_state';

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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = resolvePublicOrigin(request);
  const provider = process.env.GOOGLE_OAUTH_PROVIDER ?? 'mock';
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (
    provider !== 'google' ||
    !clientId ||
    clientId === 'CHANGE_ME' ||
    !clientSecret ||
    clientSecret === 'CHANGE_ME'
  ) {
    // Mode pengembangan/mock: arahkan ke panel simulasi Google OAuth di /login.
    return NextResponse.redirect(new URL('/login?mockGoogle=1', origin));
  }

  const state = randomUUID();
  const redirectUri = `${origin}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: state,
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth/google',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 600,
  });
  return response;
}
