import createClient, { type Middleware } from 'openapi-fetch';
import { z } from 'zod';
import {
  UserResponseSchema,
  type AuthLoginInput,
  type UserResponse,
} from '@lokala/shared';
import type { paths } from '@lokala/api-types';
import { getApiBaseUrl } from './env';
import {
  clearStoredTokens,
  getStoredTokens,
  saveStoredTokens,
} from './token-storage';

export type { paths };

const AuthTokenPayloadSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  accessTokenExpiresIn: z.number().optional(),
  user: UserResponseSchema.optional(),
});

const ApiErrorPayloadSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string };

let currentAccessToken: string | null = null;
let inflightRefreshPromise: Promise<string | null> | null = null;
let unauthenticatedHandler: (() => void) | null = null;
let customFetchImpl: typeof fetch | null = null;
let customBaseUrl: string | null = null;
let refreshRetryDelayMs = 300;

function getFetch(): typeof fetch {
  if (customFetchImpl) return customFetchImpl;
  return globalThis.fetch.bind(globalThis);
}

function getBaseUrl(): string {
  if (customBaseUrl) return customBaseUrl;
  return getApiBaseUrl();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function setOnUnauthenticated(handler: (() => void) | null): void {
  unauthenticatedHandler = handler;
}

export function configureMobileApiClientForTest(options: {
  fetchImpl?: typeof fetch | null;
  baseUrl?: string | null;
  retryDelayMs?: number;
}): void {
  if (options.fetchImpl !== undefined) {
    customFetchImpl = options.fetchImpl;
  }
  if (options.baseUrl !== undefined) {
    customBaseUrl = options.baseUrl;
  }
  if (options.retryDelayMs !== undefined) {
    refreshRetryDelayMs = options.retryDelayMs;
  }
}

export function resetMobileApiClientStateForTest(): void {
  currentAccessToken = null;
  inflightRefreshPromise = null;
  unauthenticatedHandler = null;
  customFetchImpl = null;
  customBaseUrl = null;
  refreshRetryDelayMs = 300;
}

export async function hydrateAccessTokenFromStorage(): Promise<string | null> {
  const { accessToken } = await getStoredTokens();
  currentAccessToken = accessToken;
  return accessToken;
}

async function parseErrorResponse(
  res: Response,
  fallbackMessage: string,
): Promise<{ code: string; message: string }> {
  try {
    const json: unknown = await res.json();
    const parsed = ApiErrorPayloadSchema.safeParse(json);
    if (parsed.success) {
      return parsed.data.error;
    }
  } catch {
    // Abaikan kegagalan parse JSON error.
  }
  return { code: 'UNKNOWN_ERROR', message: fallbackMessage };
}

async function callRefreshEndpoint(refreshToken: string): Promise<{
  ok: boolean;
  status: number;
  accessToken?: string;
}> {
  const res = await getFetch()(`${getBaseUrl()}/api/v1/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const json: unknown = await res.json();
  const parsed = AuthTokenPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, status: 500 };
  }

  await saveStoredTokens({
    accessToken: parsed.data.accessToken,
    refreshToken: parsed.data.refreshToken,
  });
  currentAccessToken = parsed.data.accessToken;
  return { ok: true, status: 200, accessToken: parsed.data.accessToken };
}

export async function refreshAccessToken(): Promise<string | null> {
  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }

  inflightRefreshPromise = (async () => {
    try {
      const { refreshToken } = await getStoredTokens();
      if (!refreshToken) {
        currentAccessToken = null;
        unauthenticatedHandler?.();
        return null;
      }

      const first = await callRefreshEndpoint(refreshToken);
      if (first.ok && first.accessToken) {
        return first.accessToken;
      }

      // Toleransi reuse 10 detik di API: ulangi sekali setelah ~300 ms bila refresh 401.
      if (first.status === 401) {
        await sleep(refreshRetryDelayMs);
        const latest = await getStoredTokens();
        const tokenToRetry = latest.refreshToken ?? refreshToken;
        const retry = await callRefreshEndpoint(tokenToRetry);
        if (retry.ok && retry.accessToken) {
          return retry.accessToken;
        }
      }

      await clearStoredTokens();
      currentAccessToken = null;
      unauthenticatedHandler?.();
      return null;
    } catch {
      currentAccessToken = null;
      return null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

export async function loginCourier(
  input: AuthLoginInput,
): Promise<ApiResult<{ user: UserResponse }>> {
  const res = await getFetch()(`${getBaseUrl()}/api/v1/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const err = await parseErrorResponse(res, 'Email atau password salah');
    return { ok: false, status: res.status, code: err.code, message: err.message };
  }

  const json: unknown = await res.json();
  const parsed = AuthTokenPayloadSchema.extend({
    user: UserResponseSchema,
  }).safeParse(json);

  if (!parsed.success) {
    return {
      ok: false,
      status: 500,
      code: 'INVALID_RESPONSE',
      message: 'Respons login dari server tidak valid',
    };
  }

  if (parsed.data.user.role !== 'COURIER') {
    await getFetch()(`${getBaseUrl()}/api/v1/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: parsed.data.refreshToken }),
    }).catch(() => undefined);

    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Akun ini bukan akun kurir. Aplikasi ini hanya untuk peran COURIER.',
    };
  }

  await saveStoredTokens({
    accessToken: parsed.data.accessToken,
    refreshToken: parsed.data.refreshToken,
  });
  currentAccessToken = parsed.data.accessToken;
  return { ok: true, status: 200, data: { user: parsed.data.user } };
}

export async function logoutCourier(): Promise<void> {
  const { refreshToken } = await getStoredTokens();
  if (refreshToken) {
    await getFetch()(`${getBaseUrl()}/api/v1/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  await clearStoredTokens();
  currentAccessToken = null;
}

const retrySnapshots = new WeakMap<Request, Request>();

const authMiddleware: Middleware = {
  async onRequest({ request }) {
    retrySnapshots.set(request, request.clone());
    if (!currentAccessToken) {
      await hydrateAccessTokenFromStorage();
    }
    if (currentAccessToken) {
      request.headers.set('Authorization', `Bearer ${currentAccessToken}`);
    }
    return request;
  },
  async onResponse({ request, response }) {
    if (response.status !== 401) {
      return response;
    }
    const nextToken = await refreshAccessToken();
    if (!nextToken) {
      return response;
    }
    const retryBase = retrySnapshots.get(request);
    if (!retryBase) {
      return response;
    }
    const retryReq = new Request(retryBase, {
      headers: new Headers(retryBase.headers),
    });
    retryReq.headers.set('Authorization', `Bearer ${nextToken}`);
    return getFetch()(retryReq);
  },
};

export function getMobileApiClient() {
  const client = createClient<paths>({
    baseUrl: getBaseUrl(),
    fetch: (input) => getFetch()(input),
  });
  client.use(authMiddleware);
  return client;
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = 'Terjadi kesalahan pada server',
): string {
  const parsed = ApiErrorPayloadSchema.safeParse(error);
  if (parsed.success) {
    return parsed.data.error.message;
  }
  return fallback;
}
