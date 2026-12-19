'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import type { UserResponse } from '@lokala/shared';
import { formatUserRole } from '../lib/format';
import { BrandLogo } from './brand-logo';
import { LOKALA_EASE, SPRING_TAB } from './motion/primitives';

export type SidebarIconName =
  | 'overview'
  | 'orders'
  | 'assignments'
  | 'refunds'
  | 'packages'
  | 'settings'
  | 'users'
  | 'address'
  | 'home';

export interface SidebarNavItem {
  href: string;
  label: string;
  group: string;
  icon: SidebarIconName;
  exact?: boolean;
}

export const ADMIN_SIDEBAR_ITEMS: SidebarNavItem[] = [
  {
    href: '/admin',
    label: 'Ringkasan & Laporan',
    group: 'Ikhtisar',
    icon: 'overview',
    exact: true,
  },
  {
    href: '/admin/orders',
    label: 'Semua Pesanan',
    group: 'Operasional Harian',
    icon: 'orders',
  },
  {
    href: '/admin/assignments',
    label: 'Penugasan Kurir',
    group: 'Operasional Harian',
    icon: 'assignments',
  },
  // Fitur refund disembunyikan sementara sesuai permintaan user.
  // {
  //   href: '/admin/refunds',
  //   label: 'Kelola Refund',
  //   group: 'Operasional Harian',
  //   icon: 'refunds',
  // },
  {
    href: '/admin/packages',
    label: 'Paket & Menu',
    group: 'Katalog & Sistem',
    icon: 'packages',
  },
  {
    href: '/admin/settings',
    label: 'Dapur, Ongkir & Jadwal',
    group: 'Katalog & Sistem',
    icon: 'settings',
  },
  {
    href: '/admin/users',
    label: 'Akun & Audit Log',
    group: 'Katalog & Sistem',
    icon: 'users',
  },
];

export const CHEF_SIDEBAR_ITEMS: SidebarNavItem[] = [
  {
    href: '/chef',
    label: 'Pesanan Pelanggan',
    group: 'Dapur Chef',
    icon: 'orders',
    exact: true,
  },
  {
    href: '/chef/completed',
    label: 'Pesanan Selesai',
    group: 'Dapur Chef',
    icon: 'overview',
  },
];

export const USER_SIDEBAR_ITEMS: SidebarNavItem[] = [
  {
    href: '/packages',
    label: 'Paket Mingguan',
    group: 'Menu Pelanggan',
    icon: 'packages',
  },
  {
    href: '/orders',
    label: 'Pesanan Saya',
    group: 'Menu Pelanggan',
    icon: 'orders',
  },
  {
    href: '/address',
    label: 'Alamat & Titik Peta',
    group: 'Menu Pelanggan',
    icon: 'address',
  },
];

export function isSidebarNavActive(
  pathname: string,
  item: Pick<SidebarNavItem, 'href' | 'exact'>,
): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function getSidebarItemsForRole(role: UserResponse['role']): SidebarNavItem[] {
  if (role === 'ADMIN') {
    return ADMIN_SIDEBAR_ITEMS;
  }
  if (role === 'CHEF') {
    return CHEF_SIDEBAR_ITEMS;
  }
  return USER_SIDEBAR_ITEMS;
}

function SidebarIcon({ name }: { name: SidebarIconName }) {
  const commonProps = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-5 w-5 shrink-0',
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'overview':
      return (
        <svg {...commonProps}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </svg>
      );
    case 'orders':
      return (
        <svg {...commonProps}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1.5" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      );
    case 'assignments':
      return (
        <svg {...commonProps}>
          <circle cx="6" cy="18" r="2.5" />
          <circle cx="18" cy="6" r="2.5" />
          <path d="M8.5 18h4a3.5 3.5 0 0 0 0-7h-1a3.5 3.5 0 0 1 0-7h4" />
        </svg>
      );
    case 'refunds':
      return (
        <svg {...commonProps}>
          <path d="M3 10h11a5 5 0 0 1 0 10H9" />
          <path d="m7 6-4 4 4 4" />
        </svg>
      );
    case 'packages':
      return (
        <svg {...commonProps}>
          <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
          <path d="m12 12 8-4.5" />
          <path d="M12 12v9" />
          <path d="M12 12 4 7.5" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...commonProps}>
          <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case 'users':
      return (
        <svg {...commonProps}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <path d="M16 11.5a2.5 2.5 0 1 0 0-5" />
          <path d="M17.5 19a4.5 4.5 0 0 0-3-4.2" />
        </svg>
      );
    case 'address':
      return (
        <svg {...commonProps}>
          <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case 'home':
      return (
        <svg {...commonProps}>
          <path d="m4 10.5 8-6.5 8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1v-9.5Z" />
        </svg>
      );
  }
}

function groupNavItems(items: SidebarNavItem[]): Array<{ group: string; entries: SidebarNavItem[] }> {
  const groups: Array<{ group: string; entries: SidebarNavItem[] }> = [];
  for (const item of items) {
    const existing = groups.find((g) => g.group === item.group);
    if (existing) {
      existing.entries.push(item);
    } else {
      groups.push({ group: item.group, entries: [item] });
    }
  }
  return groups;
}

interface SidebarContentProps {
  user: UserResponse;
  pathname: string;
  isLoggingOut: boolean;
  onLogout: () => void;
  onNavigate?: () => void;
  onCloseMobile?: () => void;
  layoutPrefix: string;
}

function SidebarPanelContent({
  user,
  pathname,
  isLoggingOut,
  onLogout,
  onNavigate,
  onCloseMobile,
  layoutPrefix,
}: SidebarContentProps) {
  const navItems = getSidebarItemsForRole(user.role);
  const groupedItems = groupNavItems(navItems);
  const roleAreaLabel =
    user.role === 'ADMIN' ? 'Panel Admin · Surakarta' : 'Area Pelanggan';
  const avatarInitial = (user.email.trim()[0] ?? 'L').toUpperCase();

  return (
    <div className="flex h-full flex-col bg-card text-card-foreground">
      {/* Brand Header */}
      <div className="flex min-h-[84px] items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div className="min-w-0">
          <Link
            href="/"
            onClick={onNavigate}
            aria-label="Lokala"
            className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <BrandLogo
              alt="Lokala"
              align="left"
              className="h-10 w-32 lg:h-11 lg:w-36"
              imageClassName="h-12 w-12 lg:h-14 lg:w-14 scale-[2.3]"
            />
          </Link>
          <p className="mt-1.5 truncate text-xs font-semibold text-pill-foreground">
            <span className="inline-flex items-center rounded-pill bg-pill px-2.5 py-0.5">
              {roleAreaLabel}
            </span>
          </p>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup sidebar navigasi"
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            Tutup
          </button>
        )}
      </div>

      {/* Daftar Menu Vertikal */}
      <nav
        aria-label={user.role === 'ADMIN' ? 'Navigasi dashboard admin' : 'Navigasi akun pelanggan'}
        className="flex-1 space-y-5 overflow-y-auto px-3.5 py-5"
      >
        {groupedItems.map((section) => (
          <div key={section.group} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {section.group}
            </p>
            <ul className="space-y-1">
              {section.entries.map((item) => {
                const active = isSidebarNavActive(pathname, item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={
                        active
                          ? 'relative flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-primary-foreground no-underline'
                          : 'relative flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-foreground no-underline transition-colors hover:bg-muted'
                      }
                    >
                      {active && (
                        <motion.span
                          layoutId={`${layoutPrefix}-sidebar-active`}
                          transition={SPRING_TAB}
                          className="absolute inset-0 rounded-2xl bg-primary shadow-sm"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 flex min-w-0 items-center gap-3">
                        <SidebarIcon name={item.icon} />
                        <span className="truncate">{item.label}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="space-y-1 border-t border-border pt-4">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Halaman Publik
          </p>
          <Link
            href="/"
            onClick={onNavigate}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-foreground no-underline transition-colors hover:bg-muted"
          >
            <SidebarIcon name="home" />
            <span className="truncate">Beranda Lokala</span>
          </Link>
        </div>
      </nav>

      {/* Panel Akun & Tombol Keluar */}
      <div className="border-t border-border bg-muted/40 p-4">
        <div className="flex items-center gap-3 pb-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pill font-heading text-base font-semibold text-pill-foreground"
          >
            {avatarInitial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{user.email}</p>
            <p className="truncate text-xs text-muted-foreground">{formatUserRole(user.role)}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl border-2 border-primary bg-transparent px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-pill/60 disabled:opacity-50"
        >
          {isLoggingOut ? 'Keluar...' : 'Keluar dari Akun'}
        </button>
      </div>
    </div>
  );
}

export interface WorkspaceSidebarLayoutProps {
  user: UserResponse;
  isLoggingOut: boolean;
  onLogout: () => void;
  roleMismatchBanner?: ReactNode;
  children: ReactNode;
}

export function WorkspaceSidebarLayout({
  user,
  isLoggingOut,
  onLogout,
  roleMismatchBanner,
  children,
}: WorkspaceSidebarLayoutProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const navItems = getSidebarItemsForRole(user.role);
  const activeItem = navItems.find((item) => isSidebarNavActive(pathname, item));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground lg:flex-row">
      {/* Topbar Kompak khusus Ponsel / Tablet (< 1024px) */}
      <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border bg-card/95 px-3 py-2.5 shadow-sm backdrop-blur-sm sm:px-5 sm:py-3 lg:hidden">
        <div className="justify-self-start">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-expanded={mobileOpen}
            aria-controls="lokala-sidebar-drawer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted sm:min-h-[42px] sm:gap-2 sm:px-3 sm:py-2 sm:text-sm"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              className="h-4 w-4 sm:h-5 sm:w-5"
              aria-hidden="true"
            >
              <path d="M4 7h16" />
              <path d="M4 12h16" />
              <path d="M4 17h16" />
            </svg>
            <span>Menu</span>
          </button>
        </div>

        <Link
          href="/"
          aria-label="Lokala"
          className="justify-self-center inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <BrandLogo
            alt="Lokala"
            align="center"
            className="h-9 w-24 sm:h-10 sm:w-28"
            imageClassName="h-10 w-10 sm:h-12 sm:w-12 scale-[2.2]"
          />
        </Link>

        <span className="justify-self-end max-w-[110px] truncate rounded-pill bg-pill px-2.5 py-1 text-[11px] font-semibold text-pill-foreground sm:max-w-[180px] sm:px-3 sm:text-xs">
          {activeItem?.label ??
            (user.role === 'ADMIN' ? 'Admin' : user.role === 'CHEF' ? 'Chef' : 'Pelanggan')}
        </span>
      </header>

      {/* Drawer Sidebar Geser di Ponsel */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.button
              type="button"
              aria-label="Tutup latar menu navigasi"
              onClick={() => setMobileOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.26 }}
              className="fixed inset-0 h-full w-full cursor-default border-0 bg-foreground/45 backdrop-blur-[1px]"
            />
            <motion.aside
              id="lokala-sidebar-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Menu navigasi aplikasi"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.38, ease: LOKALA_EASE }}
              className="relative z-10 flex h-full w-[284px] max-w-[85vw] flex-col border-r border-border bg-card shadow-xl"
            >
              <SidebarPanelContent
                user={user}
                pathname={pathname}
                isLoggingOut={isLoggingOut}
                onLogout={onLogout}
                onNavigate={() => setMobileOpen(false)}
                onCloseMobile={() => setMobileOpen(false)}
                layoutPrefix="mobile"
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Sidebar Kiri Tetap di Desktop (>= 1024px) */}
      <aside
        aria-label="Sidebar navigasi utama"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[272px] lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-card"
      >
        <SidebarPanelContent
          user={user}
          pathname={pathname}
          isLoggingOut={isLoggingOut}
          onLogout={onLogout}
          layoutPrefix="desktop"
        />
      </aside>

      {/* Area Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        {roleMismatchBanner}
        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
