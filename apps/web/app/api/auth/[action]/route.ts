import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { UserResponseSchema } from '@lokala/shared';

const REFRESH_COOKIE_NAME = 'lokala_rt';
// Masa berlaku refresh token: 7 hari (selaras REFRESH_TTL_SECONDS di API).
const REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const UpstreamAuthResponseSchema = z.object({
  user: UserResponseSchema,
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresIn: z.number(),
});

const UpstreamRefreshResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresIn: z.number(),
});

function getApiBaseUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
}

function isAllowedOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader) return false;
  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }
  const expectedHost =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    request.nextUrl.host;
  return originUrl.host === expectedHost;
}

function buildUpstreamHeaders(request: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    headers['X-Forwarded-For'] = forwardedFor;
  }
  return headers;
}

function setRefreshCookie(response: NextResponse, refreshToken: string): void {
  response.cookies.set({
    name: REFRESH_COOKIE_NAME,
    value: refreshToken,
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure: process.env.NODE_ENV === 'production',
    maxAge: REFRESH_MAX_AGE_SECONDS,
  });
}

function clearRefreshCookie(response: NextResponse): void {
  response.cookies.set({
    name: REFRESH_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0,
  });
}

async function parseErrorPayload(res: Response): Promise<unknown> {
  try {
    const data: unknown = await res.json();
    if (typeof data === 'object' && data !== null && 'error' in data) {
      return { error: (data as { error: unknown }).error };
    }
  } catch {
    // Fallback bila upstream gagal mengembalikan JSON.
  }
  return {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan saat menghubungi layanan autentikasi',
    },
  };
}

export async function POST(
  request: NextRequest,
  context: { params: { action: string } },
): Promise<NextResponse> {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: { code: 'FORBIDDEN', message: 'Origin tidak diizinkan' } },
      { status: 403 },
    );
  }

  const { action } = context.params;
  const apiBase = getApiBaseUrl();
  const upstreamHeaders = buildUpstreamHeaders(request);

  if (action === 'login' || action === 'register' || action === 'google') {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Body JSON tidak valid' } },
        { status: 400 },
      );
    }

    const upstreamPath = action === 'google' ? '/api/v1/auth/google' : `/api/v1/${action}`;
    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(`${apiBase}${upstreamPath}`, {
        method: 'POST',
        headers: upstreamHeaders,
        body: JSON.stringify(rawBody),
        cache: 'no-store',
      });
    } catch {
      return NextResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'Server API tidak dapat dihubungi' } },
        { status: 502 },
      );
    }

    if (!upstreamRes.ok) {
      const errPayload = await parseErrorPayload(upstreamRes);
      return NextResponse.json(errPayload, { status: upstreamRes.status });
    }

    const parsed = UpstreamAuthResponseSchema.safeParse(await upstreamRes.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'Respons autentikasi tidak valid' } },
        { status: 502 },
      );
    }

    const response = NextResponse.json(
      {
        user: parsed.data.user,
        accessToken: parsed.data.accessToken,
        accessTokenExpiresIn: parsed.data.accessTokenExpiresIn,
      },
      { status: upstreamRes.status },
    );
    setRefreshCookie(response, parsed.data.refreshToken);
    return response;
  }

  if (action === 'refresh') {
    const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
    if (!refreshToken) {
      return NextResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'Sesi tidak ditemukan' } },
        { status: 401 },
      );
    }

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(`${apiBase}/api/v1/refresh`, {
        method: 'POST',
        headers: upstreamHeaders,
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      });
    } catch {
      return NextResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'Server API tidak dapat dihubungi' } },
        { status: 502 },
      );
    }

    if (!upstreamRes.ok) {
      // Jangan hapus cookie pada 401 refresh agar retry lintas tab (toleransi reuse 10 detik)
      // dapat memakai cookie baru yang sudah diperbarui oleh tab pemenang.
      const errPayload = await parseErrorPayload(upstreamRes);
      return NextResponse.json(errPayload, { status: upstreamRes.status });
    }

    const parsed = UpstreamRefreshResponseSchema.safeParse(await upstreamRes.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'Respons refresh tidak valid' } },
        { status: 502 },
      );
    }

    const response = NextResponse.json(
      {
        accessToken: parsed.data.accessToken,
        accessTokenExpiresIn: parsed.data.accessTokenExpiresIn,
      },
      { status: 200 },
    );
    setRefreshCookie(response, parsed.data.refreshToken);
    return response;
  }

  if (action === 'logout') {
    const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
    if (refreshToken) {
      try {
        await fetch(`${apiBase}/api/v1/logout`, {
          method: 'POST',
          headers: upstreamHeaders,
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
        });
      } catch {
        // Tetap hapus cookie lokal meskipun API tidak terjangkau.
      }
    }
    const response = NextResponse.json({ message: 'Berhasil keluar' }, { status: 200 });
    clearRefreshCookie(response);
    return response;
  }

  return NextResponse.json(
    { error: { code: 'NOT_FOUND', message: 'Endpoint auth tidak ditemukan' } },
    { status: 404 },
  );
}
