import createClient, { type Middleware } from 'openapi-fetch';
import { z } from 'zod';
import {
  UserResponseSchema,
  type AuthGoogleInput,
  type AuthLoginInput,
  type AuthRegisterInput,
  type UserResponse,
} from '@lokala/shared';
import type { paths } from '@lokala/api-types';

export type { paths };

const BffRefreshPayloadSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresIn: z.number(),
});

const BffAuthPayloadSchema = z.object({
  user: UserResponseSchema,
  accessToken: z.string().min(1),
  accessTokenExpiresIn: z.number(),
});

const ApiErrorPayloadSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type BffResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string };

// ---- State level modul (bukan per komponen; aman terhadap React StrictMode) ----
let currentAccessToken: string | null = null;
let inflightRefreshPromise: Promise<string | null> | null = null;
let unauthenticatedHandler: (() => void) | null = null;
let customFetchImpl: typeof fetch | null = null;
let refreshRetryDelayMs = 300;

function getFetch(): typeof fetch {
  if (customFetchImpl) return customFetchImpl;
  return globalThis.fetch.bind(globalThis);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function getAccessToken(): string | null {
  return currentAccessToken;
}

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function setOnUnauthenticated(handler: (() => void) | null): void {
  unauthenticatedHandler = handler;
}

export function configureApiClientForTest(options: {
  fetchImpl?: typeof fetch | null;
  retryDelayMs?: number;
}): void {
  if (options.fetchImpl !== undefined) {
    customFetchImpl = options.fetchImpl;
  }
  if (options.retryDelayMs !== undefined) {
    refreshRetryDelayMs = options.retryDelayMs;
  }
}

export function resetApiClientStateForTest(): void {
  currentAccessToken = null;
  inflightRefreshPromise = null;
  unauthenticatedHandler = null;
  customFetchImpl = null;
  refreshRetryDelayMs = 300;
}

function getOriginPrefix(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
}

async function callRefreshEndpoint(): Promise<
  { status: 200; accessToken: string } | { status: number }
> {
  const fetchFn = getFetch();
  const res = await fetchFn(`${getOriginPrefix()}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });

  if (res.status === 200) {
    const parsed = BffRefreshPayloadSchema.safeParse(await res.json());
    if (parsed.success) {
      return { status: 200, accessToken: parsed.data.accessToken };
    }
    return { status: 502 };
  }

  return { status: res.status };
}

/**
 * Single-flight refresh pada level modul.
 * - Beberapa pemanggil bersamaan berbagi satu promise yang sama.
 * - Bila percobaan pertama mendapat 401 (mis. cookie baru saja dirotasi tab lain
 *   dalam jendela toleransi reuse 10 detik), tunggu ~300 ms dan coba ulang SEKALI
 *   sebelum menyatakan sesi berakhir.
 */
export function refreshAccessToken(options?: {
  notifyOnFailure?: boolean;
}): Promise<string | null> {
  const notifyOnFailure = options?.notifyOnFailure ?? true;

  if (inflightRefreshPromise !== null) {
    return inflightRefreshPromise;
  }

  inflightRefreshPromise = (async (): Promise<string | null> => {
    try {
      const first = await callRefreshEndpoint();
      if ('accessToken' in first) {
        currentAccessToken = first.accessToken;
        return first.accessToken;
      }

      if (first.status === 401) {
        await sleep(refreshRetryDelayMs);
        const second = await callRefreshEndpoint();
        if ('accessToken' in second) {
          currentAccessToken = second.accessToken;
          return second.accessToken;
        }
      }

      currentAccessToken = null;
      if (notifyOnFailure && unauthenticatedHandler) {
        unauthenticatedHandler();
      }
      return null;
    } catch {
      currentAccessToken = null;
      if (notifyOnFailure && unauthenticatedHandler) {
        unauthenticatedHandler();
      }
      return null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

async function extractBffError(res: Response): Promise<{ code: string; message: string }> {
  try {
    const parsed = ApiErrorPayloadSchema.safeParse(await res.json());
    if (parsed.success) {
      return parsed.data.error;
    }
  } catch {
    // Abaikan galat parse JSON.
  }
  return {
    code: 'INTERNAL_ERROR',
    message: 'Terjadi kesalahan saat memproses permintaan',
  };
}

async function callBffAuthEndpoint(
  action: 'login' | 'register' | 'google',
  input: unknown,
  invalidMsg: string,
): Promise<BffResult<{ user: UserResponse; accessTokenExpiresIn: number }>> {
  const fetchFn = getFetch();
  const res = await fetchFn(`/api/auth/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const err = await extractBffError(res);
    return { ok: false, status: res.status, code: err.code, message: err.message };
  }

  const parsed = BffAuthPayloadSchema.safeParse(await res.json());
  if (!parsed.success) {
    return {
      ok: false,
      status: 502,
      code: 'INTERNAL_ERROR',
      message: invalidMsg,
    };
  }

  currentAccessToken = parsed.data.accessToken;
  return {
    ok: true,
    status: res.status,
    data: {
      user: parsed.data.user,
      accessTokenExpiresIn: parsed.data.accessTokenExpiresIn,
    },
  };
}

export function getPostAuthRedirectPath(user: UserResponse): string {
  if (user.role === 'ADMIN') return '/admin';
  if (user.role === 'CHEF') return '/chef';
  if (user.role !== 'USER') return '/packages';
  if (!user.profileCompleted) return '/complete-profile';
  if (!user.hasAddress) return '/address';
  return '/packages';
}

export async function bffLogin(
  input: AuthLoginInput,
): Promise<BffResult<{ user: UserResponse; accessTokenExpiresIn: number }>> {
  return callBffAuthEndpoint('login', input, 'Respons login tidak valid');
}

export async function bffRegister(
  input: AuthRegisterInput,
): Promise<BffResult<{ user: UserResponse; accessTokenExpiresIn: number }>> {
  return callBffAuthEndpoint('register', input, 'Respons registrasi tidak valid');
}

export async function bffGoogleAuth(
  input: AuthGoogleInput,
): Promise<BffResult<{ user: UserResponse; accessTokenExpiresIn: number }>> {
  return callBffAuthEndpoint('google', input, 'Respons autentikasi Google tidak valid');
}

export async function bffLogout(): Promise<void> {
  const fetchFn = getFetch();
  currentAccessToken = null;
  try {
    await fetchFn('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  } catch {
    // Abaikan galat jaringan saat keluar.
  }
}

const NON_REFRESHABLE_PATHS = new Set([
  '/api/v1/login',
  '/api/v1/register',
  '/api/v1/refresh',
  '/api/v1/logout',
]);

const requestClones = new WeakMap<Request, Request>();
const retriedRequests = new WeakSet<Request>();

const authMiddleware: Middleware = {
  async onRequest({ request }) {
    if (currentAccessToken && !request.headers.has('Authorization')) {
      request.headers.set('Authorization', `Bearer ${currentAccessToken}`);
    }
    requestClones.set(request, request.clone());
    return request;
  },
  async onResponse({ request, response, schemaPath }) {
    if (response.status !== 401 || retriedRequests.has(request)) {
      return response;
    }
    if (NON_REFRESHABLE_PATHS.has(schemaPath)) {
      return response;
    }

    const cloned = requestClones.get(request);
    const refreshedToken = await refreshAccessToken({ notifyOnFailure: true });
    if (!refreshedToken || !cloned) {
      return response;
    }

    const retryHeaders = new Headers(cloned.headers);
    retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
    const retryRequest = new Request(cloned, { headers: retryHeaders });
    retriedRequests.add(retryRequest);
    return getFetch()(retryRequest);
  },
};

export const apiClient = createClient<paths>({
  baseUrl: getOriginPrefix(),
  fetch: (request) => getFetch()(request),
});

apiClient.use(authMiddleware);

export function createApiClient(baseUrl: string, accessToken?: string) {
  return createClient<paths>({
    baseUrl,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
}

export async function uploadAuthorizedFormData<T>(path: string, formData: FormData): Promise<T> {
  const fetchFn = getFetch();
  const buildHeaders = (token: string | null) => {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  };

  let res = await fetchFn(`${getOriginPrefix()}${path}`, {
    method: 'POST',
    headers: buildHeaders(currentAccessToken),
    body: formData,
  });

  if (res.status === 401) {
    const refreshed = await refreshAccessToken({ notifyOnFailure: true });
    if (refreshed) {
      res = await fetchFn(`${getOriginPrefix()}${path}`, {
        method: 'POST',
        headers: buildHeaders(refreshed),
        body: formData,
      });
    }
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ApiErrorPayloadSchema.safeParse(payload);
    throw new Error(parsed.success ? parsed.data.error.message : 'Gagal mengunggah foto');
  }
  return payload as T;
}
