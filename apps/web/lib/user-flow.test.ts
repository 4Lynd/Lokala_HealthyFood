import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as bffAuthPost } from '../app/api/auth/[action]/route';
import {
  apiClient,
  configureApiClientForTest,
  resetApiClientStateForTest,
  setAccessToken,
} from './api-client';
import {
  classifyCheckoutError,
  extractApiError,
  formatDayOfWeek,
  formatDeliveryFee,
} from './format';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Web USER checkout error handling (respons tiruan) & format ongkir', () => {
  afterEach(() => {
    resetApiClientStateForTest();
    vi.restoreAllMocks();
  });

  it('menampilkan pesan jelas saat server menolak harga sesi 0 (400 VALIDATION_ERROR, respons tiruan)', async () => {
    setAccessToken('user-test-token');
    configureApiClientForTest({
      fetchImpl: async () =>
        jsonResponse(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Harga sesi LUNCH hari 1 belum ditetapkan',
            },
          },
          400,
        ),
    });

    const res = await apiClient.POST('/api/v1/orders', {
      body: {
        weeklyPackageId: 'pkg-zero-price',
        days: [{ dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1 }],
      },
    });

    expect(res.response.status).toBe(400);
    const extracted = extractApiError(res.error, 'Gagal');
    const classified = classifyCheckoutError({
      status: res.response.status,
      code: extracted.code,
      message: extracted.message,
    });

    expect(classified.kind).toBe('zero_price');
    expect(classified.title).toBe('Harga Sesi Belum Ditetapkan');
    expect(classified.message).toBe('Harga sesi LUNCH hari 1 belum ditetapkan');
    expect(classified.needsAddressAction).toBe(false);
  });

  it('membedakan 409 alamat belum ada, alamat di luar jangkauan, dan cut-off terlewat', async () => {
    const scenarios = [
      {
        status: 409,
        code: 'CONFLICT',
        message: 'Alamat wajib diisi sebelum checkout',
        expectedKind: 'missing_address',
        expectedNeedsAddress: true,
      },
      {
        status: 409,
        code: 'CONFLICT',
        message: 'Alamat di luar jangkauan pengantaran (maks 15 km)',
        expectedKind: 'out_of_range',
        expectedNeedsAddress: true,
      },
      {
        status: 409,
        code: 'CONFLICT',
        message: 'Pesanan ditolak: batas pemesanan untuk hari 2 sesi LUNCH sudah lewat',
        expectedKind: 'cutoff_passed',
        expectedNeedsAddress: false,
      },
    ] as const;

    for (const s of scenarios) {
      const classified = classifyCheckoutError({
        status: s.status,
        code: s.code,
        message: s.message,
      });
      expect(classified.kind).toBe(s.expectedKind);
      expect(classified.message).toBe(s.message);
      expect(classified.needsAddressAction).toBe(s.expectedNeedsAddress);
    }
  });

  it('menampilkan ongkir 0 sebagai Gratis dan hari 1-6 sebagai Senin-Sabtu', () => {
    expect(formatDeliveryFee(0)).toBe('Gratis');
    expect(formatDeliveryFee(4000)).toContain('4.000');
    expect(formatDayOfWeek(1)).toBe('Senin');
    expect(formatDayOfWeek(6)).toBe('Sabtu');
  });
});

describe('Web BFF Auth Route Handler (/api/auth/[action])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('menolak POST dengan Origin lintas domain atau tanpa Origin (403)', async () => {
    const reqCrossOrigin = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'secret' }),
    });

    const resCross = await bffAuthPost(reqCrossOrigin, { params: { action: 'login' } });
    expect(resCross.status).toBe(403);

    const reqNoOrigin = new NextRequest('http://localhost:3000/api/auth/refresh', {
      method: 'POST',
    });
    const resNoOrigin = await bffAuthPost(reqNoOrigin, { params: { action: 'refresh' } });
    expect(resNoOrigin.status).toBe(403);
  });

  it('login menyetel cookie HttpOnly, meneruskan X-Forwarded-For, dan tidak mengirim refreshToken di JSON', async () => {
    let forwardedIpSeen: string | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const headers = new Headers(init?.headers);
      forwardedIpSeen = headers.get('X-Forwarded-For');
      return jsonResponse(
        {
          user: {
            id: 'u-1',
            email: 'pelanggan@example.com',
            role: 'USER',
            isActive: true,
            createdAt: '2026-12-09T00:00:00.000Z',
          },
          accessToken: 'access-xyz',
          refreshToken: 'secret-refresh-token-do-not-expose',
          accessTokenExpiresIn: 900,
        },
        200,
      );
    });

    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        'X-Forwarded-For': '203.0.113.42',
      },
      body: JSON.stringify({ email: 'pelanggan@example.com', password: 'Password123!' }),
    });

    const res = await bffAuthPost(req, { params: { action: 'login' } });
    expect(res.status).toBe(200);
    expect(forwardedIpSeen).toBe('203.0.113.42');

    const body = (await res.json()) as Record<string, unknown>;
    expect('refreshToken' in body).toBe(false);
    expect(body.accessToken).toBe('access-xyz');

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('lokala_rt=secret-refresh-token-do-not-expose');
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie).toContain('Path=/api/auth');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');
    expect(setCookie).toContain('Max-Age=604800');
  });

  it('logout memanggil upstream /api/v1/logout dan menghapus cookie HttpOnly', async () => {
    let logoutCalledWithToken: string | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { refreshToken?: string };
      logoutCalledWithToken = parsed.refreshToken ?? null;
      return jsonResponse({ message: 'Berhasil keluar' }, 200);
    });

    const req = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3000',
        Cookie: 'lokala_rt=rt-to-revoke',
      },
    });

    const res = await bffAuthPost(req, { params: { action: 'logout' } });
    expect(res.status).toBe(200);
    expect(logoutCalledWithToken).toBe('rt-to-revoke');

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('Max-Age=0');
  });
});

describe('Google Maps coordinate parser & konten landing Surakarta', () => {
  it('mengurai koordinat mentah maupun URL Google Maps @lat,lng dan q=lat,lng', async () => {
    const { parseGoogleMapsCoordinates, buildGoogleMapsExternalUrl } = await import(
      '../components/google-map-picker'
    );

    expect(parseGoogleMapsCoordinates('-7.568123, 110.803456')).toEqual({
      latitude: -7.568123,
      longitude: 110.803456,
    });
    expect(
      parseGoogleMapsCoordinates(
        'https://www.google.com/maps/place/Surakarta/@-7.566612,110.828234,17z/data=!3m1',
      ),
    ).toEqual({
      latitude: -7.566612,
      longitude: 110.828234,
    });
    expect(
      parseGoogleMapsCoordinates('https://www.google.com/maps/search/?api=1&query=-7.55,110.81'),
    ).toEqual({
      latitude: -7.55,
      longitude: 110.81,
    });
    expect(parseGoogleMapsCoordinates('bukan-koordinat')).toBeNull();
    expect(
      buildGoogleMapsExternalUrl({ latitude: -7.5666, longitude: 110.8282 }),
    ).toBe('https://www.google.com/maps/search/?api=1&query=-7.566600,110.828200');
  });

  it('memuat data terstruktur bisnis lokal Surakarta dan menu hari ini di content/site.ts', async () => {
    const { siteContent } = await import('../content/site');
    expect(siteContent.localBusinessJsonLd['@type']).toBe('FoodEstablishment');
    expect(siteContent.localBusinessJsonLd.address.addressLocality).toBe('Surakarta');
    expect(siteContent.todayMenu.dishes).toHaveLength(2);
    expect(siteContent.todayMenu.weeklyDays).toHaveLength(6);
  });

  it('menentukan redirect pasca-login Google OAuth sesuai kelengkapan profil & alamat', async () => {
    const { getPostAuthRedirectPath } = await import('./api-client');
    const baseUser = {
      id: 'u1',
      email: 'user@gmail.com',
      role: 'USER' as const,
      isActive: true,
      createdAt: '2026-12-10T00:00:00.000Z',
    };

    expect(
      getPostAuthRedirectPath({ ...baseUser, profileCompleted: false, hasAddress: false }),
    ).toBe('/complete-profile');
    expect(
      getPostAuthRedirectPath({ ...baseUser, profileCompleted: true, hasAddress: false }),
    ).toBe('/address');
    expect(
      getPostAuthRedirectPath({ ...baseUser, profileCompleted: true, hasAddress: true }),
    ).toBe('/packages');
    expect(
      getPostAuthRedirectPath({ ...baseUser, role: 'ADMIN', profileCompleted: false }),
    ).toBe('/admin');
  });
});
