'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatJakartaDate,
  formatRupiah,
  menuPhotoUrl,
} from '@/lib/format';
import { useAuth } from '../providers';

export default function PackagesPage() {
  const { user, isBootstrapping } = useAuth();
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const packagesQuery = useQuery({
    queryKey: ['packages-published'],
    enabled: !isBootstrapping && Boolean(user),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/packages');
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal memuat daftar paket');
        throw new Error(parsed.message);
      }
      return res.data;
    },
  });

  const singleMenusQuery = useQuery({
    queryKey: ['single-menus-published'],
    enabled: !isBootstrapping && Boolean(user),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/menus');
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal memuat daftar menu sekali pesan');
        throw new Error(parsed.message);
      }
      return res.data;
    },
  });

  const scrollCarousel = (direction: 'left' | 'right') => {
    const el = carouselRef.current;
    if (!el) return;
    const delta = direction === 'left' ? -340 : 340;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (isBootstrapping) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Memuat sesi...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-700">
        Silakan{' '}
        <Link href="/login" className="font-medium text-emerald-700 underline">
          masuk terlebih dahulu
        </Link>{' '}
        untuk melihat dan memesan menu.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Pemesanan hanya tersedia untuk akun pelanggan (USER).
      </div>
    );
  }

  const packages = packagesQuery.data ?? [];
  const singleMenus = singleMenusQuery.data ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Menu & Paket Makanan"
        description="Pilih paket mingguan (Senin–Sabtu) atau pesan menu makanan satuan sesuai tanggal & sesi pilihan Anda."
        actions={
          <Link
            href="/address"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cek Alamat Saya
          </Link>
        }
      />

      {/* Carousel Paket Mingguan (bisa digeser horizontal) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-xl font-semibold text-slate-900">
              Paket Mingguan
            </h2>
            <p className="text-xs text-slate-600">
              Geser untuk melihat pilihan paket langganan 6 hari &times; 2 sesi.
            </p>
          </div>
          {packages.length > 1 && (
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => scrollCarousel('left')}
                aria-label="Geser paket ke kiri"
                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                &larr;
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel('right')}
                aria-label="Geser paket ke kanan"
                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                &rarr;
              </button>
            </div>
          )}
        </div>

        {packagesQuery.isLoading && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Memuat paket mingguan...
          </div>
        )}

        {packagesQuery.isError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {packagesQuery.error instanceof Error
              ? packagesQuery.error.message
              : 'Gagal memuat paket'}
          </div>
        )}

        {!packagesQuery.isLoading && !packagesQuery.isError && packages.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Belum ada paket mingguan yang dipublikasikan saat ini.
          </div>
        )}

        {packages.length > 0 && (
          <div
            ref={carouselRef}
            className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3"
          >
            {packages.map((pkg) => {
              const photoSrc = menuPhotoUrl(pkg.imagePath);
              return (
                <Link
                  key={pkg.id}
                  href={`/packages/${pkg.id}`}
                  className="group flex w-[80vw] max-w-[300px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-emerald-500 hover:shadow-md sm:w-80"
                >
                  {photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={pkg.name}
                      className="h-36 w-full object-cover transition duration-300 group-hover:scale-[1.02] sm:h-44"
                    />
                  ) : (
                    <div className="flex h-36 w-full items-center justify-center bg-slate-100 text-xs font-medium text-slate-500 sm:h-44">
                      Foto Paket Mingguan
                    </div>
                  )}

                  <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 group-hover:text-emerald-700 sm:text-base">
                          {pkg.name}
                        </h3>
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {pkg.deliveryDays} hari
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatJakartaDate(pkg.weekStart)} – {formatJakartaDate(pkg.weekEnd)}
                      </p>
                      {pkg.description && (
                        <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                          {pkg.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 sm:mt-4 sm:pt-3">
                      <div>
                        <p className="text-[11px] text-slate-500">Harga Paket (12 Sesi)</p>
                        <p className="text-sm font-bold text-emerald-700 sm:text-base">
                          {formatRupiah(pkg.price)}
                        </p>
                      </div>
                      <span className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white group-hover:bg-emerald-700">
                        Pilih Paket
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Menu Makanan Sekali Pesan */}
      <section className="space-y-3 border-t border-slate-200 pt-6">
        <div>
          <h2 className="font-heading text-xl font-semibold text-slate-900">
            Menu Sekali Pesan
          </h2>
          <p className="text-xs text-slate-600">
            Pesan satuan untuk tanggal dan sesi makan (Makan Siang / Makan Malam) pilihan Anda.
          </p>
        </div>

        {singleMenusQuery.isLoading && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Memuat menu makanan...
          </div>
        )}

        {singleMenusQuery.isError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {singleMenusQuery.error instanceof Error
              ? singleMenusQuery.error.message
              : 'Gagal memuat menu sekali pesan'}
          </div>
        )}

        {!singleMenusQuery.isLoading && !singleMenusQuery.isError && singleMenus.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Belum ada menu sekali pesan yang tersedia saat ini.
          </div>
        )}

        {singleMenus.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {singleMenus.map((menu) => {
              const photoSrc = menuPhotoUrl(menu.imagePath);
              return (
                <Link
                  key={menu.id}
                  href={`/menus/${menu.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-emerald-500 hover:shadow-md"
                >
                  {photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={menu.name}
                      className="h-36 w-full object-cover transition duration-300 group-hover:scale-[1.02] sm:h-44"
                    />
                  ) : (
                    <div className="flex h-36 w-full items-center justify-center bg-slate-100 text-xs font-medium text-slate-500 sm:h-44">
                      Foto Menu Makanan
                    </div>
                  )}

                  <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 group-hover:text-emerald-700 sm:text-base">
                        {menu.name}
                      </h3>
                      {menu.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 sm:mt-1.5">
                          {menu.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 sm:mt-4 sm:pt-3">
                      <span className="text-sm font-bold text-emerald-700 sm:text-base">
                        {formatRupiah(menu.price)}
                      </span>
                      <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white group-hover:bg-emerald-700">
                        Pesan Sekarang
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
