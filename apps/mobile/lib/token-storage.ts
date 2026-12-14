import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'lokala_courier_access_token';
const REFRESH_TOKEN_KEY = 'lokala_courier_refresh_token';

export interface TokenStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  deleteItem: (key: string) => Promise<void>;
}

const defaultAdapter: TokenStorageAdapter = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItem: (key) => SecureStore.deleteItemAsync(key),
};

let storageAdapter: TokenStorageAdapter = defaultAdapter;

export function configureTokenStorageForTest(adapter: TokenStorageAdapter | null): void {
  storageAdapter = adapter ?? defaultAdapter;
}

export interface StoredTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

export async function getStoredTokens(): Promise<StoredTokens> {
  const [accessToken, refreshToken] = await Promise.all([
    storageAdapter.getItem(ACCESS_TOKEN_KEY),
    storageAdapter.getItem(REFRESH_TOKEN_KEY),
  ]);
  return { accessToken, refreshToken };
}

export async function saveStoredTokens(tokens: {
  accessToken: string;
  refreshToken: string;
}): Promise<void> {
  await Promise.all([
    storageAdapter.setItem(ACCESS_TOKEN_KEY, tokens.accessToken),
    storageAdapter.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

export async function clearStoredTokens(): Promise<void> {
  await Promise.all([
    storageAdapter.deleteItem(ACCESS_TOKEN_KEY),
    storageAdapter.deleteItem(REFRESH_TOKEN_KEY),
  ]);
}
