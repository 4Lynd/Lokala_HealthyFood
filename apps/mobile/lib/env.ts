import Constants from 'expo-constants';

export interface ResolveApiBaseUrlInput {
  rawUrl?: string;
  isDev: boolean;
  appVariant?: string;
  allowLocalHttp?: boolean;
}

const DEFAULT_DEV_API_URL = 'http://10.0.2.2:3001';

export function resolveApiBaseUrl(input: ResolveApiBaseUrlInput): string {
  const trimmed = (input.rawUrl ?? '').trim().replace(/\/+$/, '');
  const url = trimmed || (input.isDev ? DEFAULT_DEV_API_URL : '');

  if (!url) {
    throw new Error('EXPO_PUBLIC_API_URL wajib diatur untuk build rilis');
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL bukan URL yang valid');
  }

  const isHttps = parsed.protocol === 'https:';
  const isHttp = parsed.protocol === 'http:';
  if (!isHttps && !isHttp) {
    throw new Error('EXPO_PUBLIC_API_URL harus menggunakan protokol http atau https');
  }

  const isLocalPreviewAllowed =
    input.appVariant === 'courier-preview' && input.allowLocalHttp === true;
  if (!input.isDev && !isLocalPreviewAllowed && !isHttps) {
    throw new Error('Build rilis wajib menggunakan HTTPS untuk EXPO_PUBLIC_API_URL');
  }

  return url;
}

function readExtra(): {
  appVariant?: string;
  apiUrl?: string;
  allowLocalHttp?: boolean;
} {
  const extra = Constants.expoConfig?.extra;
  if (!extra || typeof extra !== 'object') return {};
  return {
    appVariant: typeof extra.appVariant === 'string' ? extra.appVariant : undefined,
    apiUrl: typeof extra.apiUrl === 'string' ? extra.apiUrl : undefined,
    allowLocalHttp: extra.allowLocalHttp === true,
  };
}

export function getApiBaseUrl(): string {
  const extra = readExtra();
  const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
  return resolveApiBaseUrl({
    rawUrl: extra.apiUrl || process.env.EXPO_PUBLIC_API_URL,
    isDev,
    appVariant: extra.appVariant ?? process.env.APP_VARIANT,
    allowLocalHttp:
      extra.allowLocalHttp || process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP === 'true',
  });
}
