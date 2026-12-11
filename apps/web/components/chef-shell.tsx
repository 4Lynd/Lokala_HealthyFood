'use client';

import type { ReactNode } from 'react';
import { useAuth } from '../app/providers';
import { ButtonLink } from './ui/button';
import { Badge, Card, CardDescription, CardTitle } from './ui/card';

export function ChefShell({ children }: { children: ReactNode }) {
  const { user, isBootstrapping } = useAuth();

  if (isBootstrapping) {
    return (
      <Card className="border border-border">
        <p className="text-sm font-medium text-muted-foreground">
          Memuat sesi dapur chef...
        </p>
      </Card>
    );
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-xl border border-border">
        <Badge tone="pill" className="self-start">
          Dapur Chef Lokala
        </Badge>
        <CardTitle className="text-2xl text-primary sm:text-3xl">
          Masuk sebagai Chef untuk Melanjutkan
        </CardTitle>
        <CardDescription>
          Halaman dapur ini memerlukan autentikasi akun berperan CHEF.
        </CardDescription>
        <div className="flex flex-wrap gap-3 pt-2">
          <ButtonLink href="/login" variant="default">
            Masuk ke Akun Chef
          </ButtonLink>
          <ButtonLink href="/" variant="outline">
            Kembali ke Beranda
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (user.role !== 'CHEF') {
    return (
      <Card className="mx-auto max-w-xl border border-red-300 bg-red-50 text-red-950">
        <span className="inline-flex self-start rounded-pill bg-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-950">
          Akses Ditolak (403)
        </span>
        <h1 className="font-heading text-2xl font-semibold text-red-950 sm:text-3xl">
          Halaman Khusus Dapur Chef
        </h1>
        <p className="text-sm leading-relaxed text-red-900 sm:text-base">
          Anda sedang masuk dengan peran <strong>{user.role}</strong> ({user.email}). Gunakan akun
          berperan <strong>CHEF</strong> untuk melihat pesanan pelanggan dan menandai masakan
          selesai.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          {user.role === 'ADMIN' && (
            <ButtonLink href="/admin" variant="default">
              Ke Panel Admin
            </ButtonLink>
          )}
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

  return <>{children}</>;
}
