'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UserResponse } from '@lokala/shared';
import {
  apiClient,
  bffLogout,
  getAccessToken,
  refreshAccessToken,
  setOnUnauthenticated,
} from '../lib/api-client';

interface AuthContextValue {
  user: UserResponse | null;
  isBootstrapping: boolean;
  setAuthenticatedUser: (user: UserResponse) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PUBLIC_PATHS = new Set(['/', '/login', '/register']);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipanggil di dalam AppProviders');
  }
  return ctx;
}

function AppShell({ children }: { children: ReactNode }) {
  const { user, isBootstrapping, logout } = useAuth();
  const pathname = usePathname();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  if (pathname === '/') {
    return <>{children}</>;
  }

  const isAdminRoute = pathname.startsWith('/admin');
  const containerMaxWidth = isAdminRoute ? 'max-w-[1184px]' : 'max-w-5xl';

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const showRoleMismatchBanner =
    Boolean(user) &&
    ((isAdminRoute && user?.role !== 'ADMIN') ||
      (!isAdminRoute &&
        !PUBLIC_PATHS.has(pathname) &&
        user?.role !== 'USER'));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div
          className={`mx-auto flex ${containerMaxWidth} flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6`}
        >
          <div className="flex flex-wrap items-center gap-5 sm:gap-6">
            <Link
              href="/"
              className="font-heading text-2xl font-semibold text-primary hover:underline"
            >
              Lokala
            </Link>

            {user && user.role === 'USER' && (
              <nav
                aria-label="Navigasi pelanggan"
                className="flex flex-wrap items-center gap-4 text-sm font-medium text-foreground"
              >
                <Link
                  href="/packages"
                  className={
                    pathname.startsWith('/packages')
                      ? 'font-semibold text-primary underline underline-offset-4'
                      : 'hover:text-primary hover:underline'
                  }
                >
                  Paket Mingguan
                </Link>
                <Link
                  href="/orders"
                  className={
                    pathname.startsWith('/orders')
                      ? 'font-semibold text-primary underline underline-offset-4'
                      : 'hover:text-primary hover:underline'
                  }
                >
                  Pesanan Saya
                </Link>
                <Link
                  href="/address"
                  className={
                    pathname.startsWith('/address')
                      ? 'font-semibold text-primary underline underline-offset-4'
                      : 'hover:text-primary hover:underline'
                  }
                >
                  Alamat
                </Link>
              </nav>
            )}

            {user && user.role === 'ADMIN' && (
              <nav
                aria-label="Pintasan admin"
                className="flex flex-wrap items-center gap-3 text-sm font-medium text-foreground"
              >
                <span className="rounded-pill bg-pill px-3 py-1 text-xs font-semibold text-pill-foreground">
                  ADMIN
                </span>
                <Link
                  href="/admin"
                  className={
                    isAdminRoute
                      ? 'font-semibold text-primary underline underline-offset-4'
                      : 'hover:text-primary hover:underline'
                  }
                >
                  Dashboard Admin
                </Link>
              </nav>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-sm sm:gap-3">
            {isBootstrapping ? (
              <span className="text-muted-foreground">Memuat sesi...</span>
            ) : user ? (
              <>
                <span className="max-w-[200px] truncate text-muted-foreground sm:max-w-none">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="inline-flex min-h-[40px] items-center rounded-pill border-2 border-primary px-4 py-1.5 font-semibold text-primary hover:bg-pill/60 disabled:opacity-50"
                >
                  {isLoggingOut ? 'Keluar...' : 'Keluar'}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex min-h-[40px] items-center rounded-pill border-2 border-primary px-4 py-1.5 font-semibold text-primary hover:bg-pill/60"
                >
                  Masuk
                </Link>
                <Link
                  href="/register"
                  className="inline-flex min-h-[40px] items-center rounded-pill border-2 border-primary bg-primary px-4 py-1.5 font-semibold text-primary-foreground hover:opacity-95"
                >
                  Daftar
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {showRoleMismatchBanner && user && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div className={`mx-auto flex ${containerMaxWidth} flex-wrap items-center justify-between gap-2`}>
            {user.role === 'ADMIN' ? (
              <>
                <span>
                  Anda masuk sebagai <strong>ADMIN</strong>. Halaman ini ditujukan untuk pelanggan (
                  <strong>USER</strong>).
                </span>
                <Link href="/admin" className="font-semibold text-primary underline">
                  Buka Dashboard Admin
                </Link>
              </>
            ) : (
              <span>
                Anda masuk sebagai peran <strong>{user.role}</strong>. Silakan gunakan halaman yang
                sesuai dengan peran akun Anda.
              </span>
            )}
          </div>
        </div>
      )}

      <main className={`mx-auto w-full ${containerMaxWidth} flex-1 px-4 py-6 sm:px-6`}>
        {children}
      </main>
    </div>
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const [user, setUser] = useState<UserResponse | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    setOnUnauthenticated(() => {
      setUser(null);
      queryClient.clear();
      if (!PUBLIC_PATHS.has(pathname)) {
        router.replace('/login');
      }
    });
    return () => {
      setOnUnauthenticated(null);
    };
  }, [pathname, queryClient, router]);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        const token =
          getAccessToken() ?? (await refreshAccessToken({ notifyOnFailure: false }));
        if (!token) {
          if (active) setUser(null);
          return;
        }
        const meRes = await apiClient.GET('/api/v1/me');
        if (!active) return;
        if (meRes.data) {
          setUser(meRes.data);
        } else {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsBootstrapping(false);
        }
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, []);

  const setAuthenticatedUser = useCallback((nextUser: UserResponse) => {
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    await bffLogout();
    queryClient.clear();
    setUser(null);
    router.push('/login');
  }, [queryClient, router]);

  const authValue = useMemo<AuthContextValue>(
    () => ({
      user,
      isBootstrapping,
      setAuthenticatedUser,
      logout,
    }),
    [user, isBootstrapping, setAuthenticatedUser, logout],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={authValue}>
        <AppShell>{children}</AppShell>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
