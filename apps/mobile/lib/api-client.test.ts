import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveApiBaseUrl } from './env';
import {
  configureMobileApiClientForTest,
  getMobileApiClient,
  loginCourier,
  logoutCourier,
  refreshAccessToken,
  resetMobileApiClientStateForTest,
  setOnUnauthenticated,
} from './api-client';
import {
  configureTokenStorageForTest,
  getStoredTokens,
  saveStoredTokens,
} from './token-storage';

vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: {} } },
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

function extractUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      store.set(key, value);
    },
    deleteItem: async (key: string) => {
      store.delete(key);
    },
  };
}

describe('Mobile env.resolveApiBaseUrl', () => {
  it('memakai 10.0.2.2:3001 sebagai default di mode dev', () => {
    expect(resolveApiBaseUrl({ isDev: true })).toBe('http://10.0.2.2:3001');
  });

  it('menolak URL non-HTTPS pada build rilis produksi', () => {
    expect(() =>
      resolveApiBaseUrl({
        rawUrl: 'http://api.lokala.id',
        isDev: false,
        appVariant: 'courier',
      }),
    ).toThrow(/HTTPS/i);
  });

  it('mengizinkan HTTPS pada build rilis produksi', () => {
    expect(
      resolveApiBaseUrl({
        rawUrl: 'https://api.lokala.id/',
        isDev: false,
        appVariant: 'courier',
      }),
    ).toBe('https://api.lokala.id');
  });

  it('mengizinkan localhost HTTP pada preview hanya jika allowLocalHttp=true', () => {
    expect(
      resolveApiBaseUrl({
        rawUrl: 'http://localhost:3001',
        isDev: false,
        appVariant: 'courier-preview',
        allowLocalHttp: true,
      }),
    ).toBe('http://localhost:3001');
  });
});

describe('Mobile api-client (SecureStore, single-flight refresh, retry 300ms, role COURIER)', () => {
  beforeEach(() => {
    resetMobileApiClientStateForTest();
    configureTokenStorageForTest(createMemoryStorage());
  });

  afterEach(() => {
    configureTokenStorageForTest(null);
    resetMobileApiClientStateForTest();
  });

  it('menggabungkan beberapa refresh bersamaan (single-flight) menjadi 1 panggilan HTTP', async () => {
    await saveStoredTokens({ accessToken: 'old-access', refreshToken: 'rt-1' });
    let refreshCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = extractUrl(input);
      if (url.endsWith('/api/v1/refresh')) {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return new Response(
          JSON.stringify({
            accessToken: 'new-access',
            refreshToken: 'rt-2',
            accessTokenExpiresIn: 900,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    };

    configureMobileApiClientForTest({
      fetchImpl: mockFetch,
      baseUrl: 'https://api.lokala.test',
      retryDelayMs: 0,
    });

    const [a, b, c] = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(refreshCalls).toBe(1);
    expect(a).toBe('new-access');
    expect(b).toBe('new-access');
    expect(c).toBe('new-access');
    expect(await getStoredTokens()).toEqual({
      accessToken: 'new-access',
      refreshToken: 'rt-2',
    });
  });

  it('mengulangi refresh sekali setelah 401 pertama dan berhasil bila percobaan kedua 200', async () => {
    await saveStoredTokens({ accessToken: 'old-access', refreshToken: 'rt-1' });
    let attempt = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = extractUrl(input);
      if (url.endsWith('/api/v1/refresh')) {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'reused' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            accessToken: 'recovered-access',
            refreshToken: 'rt-3',
            accessTokenExpiresIn: 900,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    };

    configureMobileApiClientForTest({
      fetchImpl: mockFetch,
      baseUrl: 'https://api.lokala.test',
      retryDelayMs: 1,
    });

    const token = await refreshAccessToken();
    expect(attempt).toBe(2);
    expect(token).toBe('recovered-access');
  });

  it('berhenti setelah 1 retry bila refresh 401 dua kali, menghapus token, dan memanggil onUnauthenticated', async () => {
    await saveStoredTokens({ accessToken: 'old-access', refreshToken: 'rt-1' });
    let attempt = 0;
    let unauthenticatedCount = 0;
    setOnUnauthenticated(() => {
      unauthenticatedCount += 1;
    });

    const mockFetch: typeof fetch = async () => {
      attempt += 1;
      return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'expired' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    configureMobileApiClientForTest({
      fetchImpl: mockFetch,
      baseUrl: 'https://api.lokala.test',
      retryDelayMs: 1,
    });

    const token = await refreshAccessToken();
    expect(attempt).toBe(2);
    expect(token).toBeNull();
    expect(unauthenticatedCount).toBe(1);
    expect(await getStoredTokens()).toEqual({ accessToken: null, refreshToken: null });
  });

  it('menolak login peran non-COURIER dan tidak menyimpan token di SecureStore', async () => {
    let logoutCalled = false;
    const mockFetch: typeof fetch = async (input) => {
      const url = extractUrl(input);
      if (url.endsWith('/api/v1/login')) {
        return new Response(
          JSON.stringify({
            accessToken: 'user-access',
            refreshToken: 'user-rt',
            accessTokenExpiresIn: 900,
            user: {
              id: 'u-1',
              email: 'pelanggan@example.com',
              role: 'USER',
              isActive: true,
              createdAt: '2026-12-11T00:00:00.000Z',
              name: 'Pelanggan',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/logout')) {
        logoutCalled = true;
        return new Response(JSON.stringify({ message: 'ok' }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    };

    configureMobileApiClientForTest({
      fetchImpl: mockFetch,
      baseUrl: 'https://api.lokala.test',
    });

    const res = await loginCourier({
      email: 'pelanggan@example.com',
      password: 'Password123!',
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.message).toContain('COURIER');
    }
    expect(logoutCalled).toBe(true);
    expect(await getStoredTokens()).toEqual({ accessToken: null, refreshToken: null });
  });

  it('apiClient otomatis refresh saat menerima 401 dan mengulang request asli, lalu logout membersihkan token', async () => {
    await saveStoredTokens({ accessToken: 'expired-at', refreshToken: 'rt-1' });
    let meCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const req =
        input instanceof Request
          ? input
          : new Request(input instanceof URL ? input.toString() : input);
      if (req.url.endsWith('/api/v1/me')) {
        meCalls += 1;
        const auth = req.headers.get('Authorization');
        if (auth === 'Bearer fresh-at') {
          return new Response(
            JSON.stringify({
              id: 'c-1',
              email: 'kurir@example.com',
              role: 'COURIER',
              name: 'Kurir Budi',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'expired' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (req.url.endsWith('/api/v1/refresh')) {
        return new Response(
          JSON.stringify({
            accessToken: 'fresh-at',
            refreshToken: 'rt-2',
            accessTokenExpiresIn: 900,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (req.url.endsWith('/api/v1/logout')) {
        return new Response(JSON.stringify({ message: 'ok' }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 404 });
    };

    configureMobileApiClientForTest({
      fetchImpl: mockFetch,
      baseUrl: 'https://api.lokala.test',
      retryDelayMs: 1,
    });

    const client = getMobileApiClient();
    const { data, response } = await client.GET('/api/v1/me');
    expect(meCalls).toBe(2);
    expect(response.status).toBe(200);
    expect(data?.role).toBe('COURIER');

    await logoutCourier();
    expect(await getStoredTokens()).toEqual({ accessToken: null, refreshToken: null });
  });
});
