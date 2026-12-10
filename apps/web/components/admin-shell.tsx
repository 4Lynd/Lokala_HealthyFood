'use client';

import type { ReactNode } from 'react';
import { useAuth } from '../app/providers';
import { ButtonLink } from './ui/button';
import { Badge, Card, CardDescription, CardTitle } from './ui/card';
import {
  ADMIN_SIDEBAR_ITEMS,
  isSidebarNavActive,
  type SidebarNavItem,
} from './workspace-sidebar';

export type AdminNavItem = SidebarNavItem;
export const ADMIN_NAV_ITEMS: SidebarNavItem[] = ADMIN_SIDEBAR_ITEMS;
export const isAdminNavActive = isSidebarNavActive;

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, isBootstrapping } = useAuth();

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

  // Navigasi modul kini terpusat di WorkspaceSidebarLayout (kiri di desktop, drawer di ponsel).
  return <>{children}</>;
}
