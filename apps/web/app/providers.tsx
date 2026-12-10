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
import { Button, ButtonLink } from '../components/ui/button';
import { WorkspaceSidebarLayout } from '../components/workspace-sidebar';
import { siteContent } from '../content/site';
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
const AUTH_FORM_PATHS = new Set(['/login', '/register', '/complete-profile']);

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

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const isAdminRoute = pathname.startsWith('/admin');
  const isAuthFormPage = AUTH_FORM_PATHS.has(pathname);

  // Gunakan layout Sidebar penuh saat pengguna sudah masuk (USER maupun ADMIN) di halaman aplikasi.
  if (user && !isAuthFormPage) {
    const showRoleMismatchBanner =
      (isAdminRoute && user.role !== 'ADMIN') ||
      (!isAdminRoute && !PUBLIC_PATHS.has(pathname) && user.role !== 'USER');

    const mismatchNode = showRoleMismatchBanner ? (
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-2">
          {user.role === 'ADMIN' ? (
            <>
              <span>
                Anda masuk sebagai <strong>ADMIN</strong>. Halaman ini ditujukan untuk pelanggan (
                <strong>USER</strong>).
              </span>
              <Link href="/admin" className="font-semibold text-primary underline">
                Kembali ke Panel Admin
              </Link>
            </>
          ) : (
            <span>
              Anda masuk sebagai peran <strong>{user.role}</strong>. Silakan gunakan menu di sidebar
              kiri yang sesuai dengan peran akun Anda.
            </span>
          )}
        </div>
      </div>
    ) : null;

    return (
      <WorkspaceSidebarLayout
        user={user}
        isLoggingOut={isLoggingOut}
        onLogout={handleLogout}
        roleMismatchBanner={mismatchNode}
      >
        {children}
      </WorkspaceSidebarLayout>
    );
  }

  // Header seragam dengan landing page untuk halaman /login, /register, /complete-profile, atau saat sesi belum login.
  const { header } = siteContent;
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/95 shadow-sm backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
          <Link
            href={header.brandHref}
            className="font-heading text-[28px] font-semibold leading-none text-primary no-underline hover:underline"
          >
            {header.brandName}
          </Link>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {isBootstrapping ? (
              <span className="text-sm text-muted-foreground">Memuat sesi...</span>
            ) : user ? (
              <>
                <ButtonLink
                  href={user.role === 'ADMIN' ? '/admin' : '/packages'}
                  variant="default"
                  size="sm"
                  className="sm:min-h-[48px] sm:px-6 sm:text-base"
                >
                  {user.role === 'ADMIN' ? 'Ke Panel Admin' : 'Ke Area Pelanggan'}
                </ButtonLink>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="sm:min-h-[48px] sm:px-6 sm:text-base"
                >
                  {isLoggingOut ? 'Keluar...' : 'Keluar'}
                </Button>
              </>
            ) : (
              <>
                <ButtonLink
                  href={header.loginLink.href}
                  variant="outline"
                  size="sm"
                  className="sm:min-h-[48px] sm:px-6 sm:text-base"
                >
                  {header.loginLink.label}
                </ButtonLink>
                <ButtonLink
                  href={header.registerLink.href}
                  variant="default"
                  size="sm"
                  className="sm:min-h-[48px] sm:px-6 sm:text-base"
                >
                  {header.registerLink.label}
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 py-8 sm:px-8 lg:px-12">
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

  useEffect(() => {
    if (isBootstrapping || !user) return;
    if (
      user.role === 'USER' &&
      user.profileCompleted === false &&
      pathname !== '/complete-profile' &&
      !PUBLIC_PATHS.has(pathname)
    ) {
      router.replace('/complete-profile');
    }
  }, [isBootstrapping, user, pathname, router]);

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
