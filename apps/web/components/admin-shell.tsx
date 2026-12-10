'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../app/providers';
import { ButtonLink } from './ui/button';
import { Badge, Card, CardDescription, CardTitle } from './ui/card';

export interface AdminNavItem {
  href: string;
  label: string;
  exact?: boolean;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: '/admin', label: 'Ringkasan', exact: true },
  { href: '/admin/settings', label: 'Dapur, Ongkir & Jadwal' },
  { href: '/admin/packages', label: 'Paket & Menu' },
  { href: '/admin/orders', label: 'Semua Pesanan' },
  { href: '/admin/assignments', label: 'Penugasan Kurir' },
  { href: '/admin/refunds', label: 'Kelola Refund' },
  { href: '/admin/users', label: 'Akun & Audit Log' },
];

export function isAdminNavActive(pathname: string, item: AdminNavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, isBootstrapping } = useAuth();
  const pathname = usePathname();

  if (isBootstrapping) {
    return (
      <Card className="border border-border">
        <p className="text-sm font-medium text-muted-foreground">
          Memuat sesi operasional admin...
        </p>
      </Card>
    );
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-xl border border-border">
        <Badge tone="pill" className="self-start">
          Panel Admin Lokala
        </Badge>
        <CardTitle className="text-2xl text-primary sm:text-3xl">
          Masuk sebagai Admin untuk Melanjutkan
        </CardTitle>
        <CardDescription>
          Halaman dashboard operasional ini memerlukan autentikasi akun berperan ADMIN.
        </CardDescription>
        <div className="flex flex-wrap gap-3 pt-2">
          <ButtonLink href="/login" variant="default">
            Masuk ke Akun Admin
          </ButtonLink>
          <ButtonLink href="/" variant="outline">
            Kembali ke Beranda
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (user.role !== 'ADMIN') {
    return (
      <Card className="mx-auto max-w-xl border border-red-300 bg-red-50 text-red-950">
        <span className="inline-flex self-start rounded-pill bg-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-950">
          Akses Ditolak (403)
        </span>
        <h1 className="font-heading text-2xl font-semibold text-red-950 sm:text-3xl">
          Halaman Khusus Admin Operasional
        </h1>
        <p className="text-sm leading-relaxed text-red-900 sm:text-base">
          Anda sedang masuk dengan peran <strong>{user.role}</strong> ({user.email}). Gunakan akun
          berperan <strong>ADMIN</strong> untuk mengakses pengaturan dapur, paket, pesanan,
          penugasan kurir, dan refund.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          {user.role === 'USER' && (
            <ButtonLink href="/packages" variant="default">
              Ke Paket Pelanggan
            </ButtonLink>
          )}
          <ButtonLink href="/" variant="outline">
            Ke Halaman Utama
          </ButtonLink>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="rounded-card border border-border bg-muted p-5 sm:p-7">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <Badge tone="pill">Panel Operasional Lokala · Surakarta</Badge>
              <p className="text-sm text-muted-foreground">
                Kelola lokasi dapur, tarif ongkir di atas radius gratis, jadwal sesi masak &amp;
                antar, paket mingguan, pesanan, kurir, refund, dan akun.
              </p>
            </div>
            <ButtonLink href="/" variant="outline" size="sm">
              Lihat Halaman Publik
            </ButtonLink>
          </div>

          <nav
            aria-label="Menu modul dashboard admin"
            className="flex flex-wrap gap-2 border-t border-border pt-4"
          >
            {ADMIN_NAV_ITEMS.map((item) => {
              const active = isAdminNavActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={
                    active
                      ? 'inline-flex min-h-[44px] items-center rounded-pill border-2 border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground no-underline'
                      : 'inline-flex min-h-[44px] items-center rounded-pill border-2 border-primary bg-card px-4 py-2 text-sm font-semibold text-primary no-underline hover:bg-pill/70'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </section>

      <div>{children}</div>
    </div>
  );
}
