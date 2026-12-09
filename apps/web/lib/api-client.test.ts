import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  configureApiClientForTest,
  getAccessToken,
  refreshAccessToken,
  resetApiClientStateForTest,
  setAccessToken,
  setOnUnauthenticated,
} from './api-client';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Web api-client single-flight refresh & retry', () => {
  afterEach(() => {
    resetApiClientStateForTest();
  });

  it('menggabungkan beberapa refresh bersamaan (single-flight level modul) menjadi 1 panggilan HTTP', async () => {
    let refreshCallCount = 0;
    const mockFetch: typeof fetch = async () => {
      refreshCallCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return jsonResponse(
        { accessToken: 'fresh-token-1', accessTokenExpiresIn: 900 },
        200,
      );
    };

    configureApiClientForTest({ fetchImpl: mockFetch, retryDelayMs: 10 });

    const results = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(results).toEqual([
      'fresh-token-1',
      'fresh-token-1',
      'fresh-token-1',
      'fresh-token-1',
      'fresh-token-1',
    ]);
    expect(getAccessToken()).toBe('fresh-token-1');
  });

  it('saat refresh pertama 401, mencoba ulang sekali setelah jeda dan berhasil bila cookie sudah terbarui', async () => {
    let refreshCallCount = 0;
    const onUnauth = vi.fn();
    setOnUnauthenticated(onUnauth);

    const mockFetch: typeof fetch = async () => {
      refreshCallCount += 1;
      if (refreshCallCount === 1) {
        return jsonResponse(
          { error: { code: 'UNAUTHORIZED', message: 'Kalah race tab lain' } },
          401,
        );
      }
      return jsonResponse(
        { accessToken: 'token-from-winning-tab', accessTokenExpiresIn: 900 },
        200,
      );
    };

    configureApiClientForTest({ fetchImpl: mockFetch, retryDelayMs: 20 });

    const token = await refreshAccessToken();
    expect(refreshCallCount).toBe(2);
    expect(token).toBe('token-from-winning-tab');
    expect(getAccessToken()).toBe('token-from-winning-tab');
    expect(onUnauth).not.toHaveBeenCalled();
  });

  it('saat refresh gagal 401 dua kali berturut-turut, berhenti setelah 1 retry dan memanggil onUnauthenticated', async () => {
    let refreshCallCount = 0;
    const onUnauth = vi.fn();
    setAccessToken('expired-token');
    setOnUnauthenticated(onUnauth);

    const mockFetch: typeof fetch = async () => {
      refreshCallCount += 1;
      return jsonResponse(
        { error: { code: 'UNAUTHORIZED', message: 'Sesi berakhir' } },
        401,
      );
    };

    configureApiClientForTest({ fetchImpl: mockFetch, retryDelayMs: 15 });

    const token = await refreshAccessToken();
    expect(refreshCallCount).toBe(2);
    expect(token).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it('middleware apiClient melakukan single-flight refresh dan mengulang request saat menerima 401', async () => {
    let refreshCalls = 0;
    let meCalls = 0;
    setAccessToken('stale-access-token');

    const mockFetch: typeof fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      const url = new URL(req.url, 'http://localhost:3000');

      if (url.pathname === '/api/auth/refresh') {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return jsonResponse(
          { accessToken: 'rotated-access-token', accessTokenExpiresIn: 900 },
          200,
        );
      }

      if (url.pathname === '/api/v1/me') {
        meCalls += 1;
        const auth = req.headers.get('Authorization');
        if (auth !== 'Bearer rotated-access-token') {
          return jsonResponse(
            { error: { code: 'UNAUTHORIZED', message: 'Token kedaluwarsa' } },
            401,
          );
        }
        return jsonResponse(
          {
            id: 'u1',
            email: 'user@example.com',
            role: 'USER',
            isActive: true,
            createdAt: '2026-12-09T00:00:00.000Z',
          },
          200,
        );
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    };

    configureApiClientForTest({ fetchImpl: mockFetch, retryDelayMs: 10 });

    const [r1, r2] = await Promise.all([
      apiClient.GET('/api/v1/me'),
      apiClient.GET('/api/v1/me'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(4); // 2 percobaan awal (401) + 2 ulangan setelah 1 refresh
    expect(r1.data?.email).toBe('user@example.com');
    expect(r2.data?.email).toBe('user@example.com');
  });
});
