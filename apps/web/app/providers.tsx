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
import { MotionConfig } from 'framer-motion';
import type { UserResponse } from '@lokala/shared';
import { BrandLogo } from '../components/brand-logo';
import { HeaderAuthActions } from '../components/header-auth-actions';
import { PageTransition } from '../components/motion/page-transition';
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
  const isChefRoute = pathname.startsWith('/chef');
  const isAuthFormPage = AUTH_FORM_PATHS.has(pathname);

  // Gunakan layout Sidebar penuh saat pengguna sudah masuk di halaman aplikasi.
  if (user && !isAuthFormPage) {
    const showRoleMismatchBanner =
      (isAdminRoute && user.role !== 'ADMIN') ||
      (isChefRoute && user.role !== 'CHEF') ||
      (!isAdminRoute && !isChefRoute && !PUBLIC_PATHS.has(pathname) && user.role !== 'USER');

    const mismatchNode = showRoleMismatchBanner ? (
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:px-6 lg:px-10">
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {user.role === 'ADMIN' ? (
            <>
              <span>
                Anda masuk sebagai <strong>ADMIN</strong>. Halaman ini ditujukan untuk peran lain.
              </span>
              <Link href="/admin" className="font-semibold text-primary underline">
                Kembali ke Panel Admin
              </Link>
            </>
          ) : user.role === 'CHEF' ? (
            <>
              <span>
                Anda masuk sebagai <strong>CHEF</strong>. Halaman ini bukan area dapur chef.
              </span>
              <Link href="/chef" className="font-semibold text-primary underline">
                Kembali ke Dapur Chef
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
        <PageTransition>{children}</PageTransition>
      </WorkspaceSidebarLayout>
    );
  }

  // Header seragam dengan landing page untuk halaman /login, /register, /complete-profile, atau saat sesi belum login.
  const { header } = siteContent;
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b border-border/60 bg-background/95 shadow-sm backdrop-blur-sm">
        <div className="flex w-full items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-8 sm:py-4 lg:px-12">
          <Link
            href={header.brandHref}
            aria-label={header.brandName}
            className="inline-flex shrink-0 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <BrandLogo alt={header.brandName} align="left" />
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <HeaderAuthActions
              user={user}
              isBootstrapping={isBootstrapping}
              onLogout={logout}
            />
          </div>
        </div>
      </header>

      <main className="w-full flex-1 px-5 py-8 sm:px-8 lg:px-12">
        <PageTransition>{children}</PageTransition>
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
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={authValue}>
          <AppShell>{children}</AppShell>
        </AuthContext.Provider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
