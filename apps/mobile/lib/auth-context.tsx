import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthLoginInput, UserResponse } from '@lokala/shared';
import {
  getMobileApiClient,
  hydrateAccessTokenFromStorage,
  loginCourier,
  logoutCourier,
  setOnUnauthenticated,
  type ApiResult,
} from './api-client';
import { clearStoredTokens } from './token-storage';

interface AuthContextValue {
  user: UserResponse | null;
  isLoading: boolean;
  login: (input: AuthLoginInput) => Promise<ApiResult<{ user: UserResponse }>>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setOnUnauthenticated(() => {
      setUser(null);
    });

    let active = true;
    async function bootstrap() {
      try {
        const token = await hydrateAccessTokenFromStorage();
        if (!token) {
          if (active) setUser(null);
          return;
        }
        const client = getMobileApiClient();
        const { data, response } = await client.GET('/api/v1/me');
        if (!active) return;

        if (response.ok && data && data.role === 'COURIER') {
          setUser(data);
        } else {
          await clearStoredTokens();
          setUser(null);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
      setOnUnauthenticated(null);
    };
  }, []);

  const login = useCallback(async (input: AuthLoginInput) => {
    const result = await loginCourier(input);
    if (result.ok) {
      setUser(result.data.user);
    }
    return result;
  }, []);

  const logout = useCallback(async () => {
    await logoutCourier();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, isLoading, login, logout }),
    [user, isLoading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipanggil di dalam AuthProvider');
  }
  return ctx;
}
