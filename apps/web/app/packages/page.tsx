'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatJakartaDate,
  formatMealSlot,
  formatRupiah,
} from '@/lib/format';
import { useAuth } from '../providers';

export default function PackagesPage() {
  const { user, isBootstrapping } = useAuth();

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
        untuk melihat dan memesan paket mingguan.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Pemesanan paket hanya tersedia untuk akun pelanggan (USER).
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Paket Mingguan Tersedia</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pilih paket untuk menentukan hari (Senin–Sabtu), sesi makan siang/malam, dan jumlah box.
          </p>
        </div>
        <Link
          href="/address"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cek Alamat Saya
        </Link>
      </div>

      {packagesQuery.isLoading && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Memuat daftar paket mingguan...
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

      {packagesQuery.data && packagesQuery.data.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Belum ada paket mingguan yang dipublikasikan saat ini.
        </div>
      )}

      {packagesQuery.data && packagesQuery.data.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {packagesQuery.data.map((pkg) => (
            <article
              key={pkg.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">{pkg.name}</h2>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    {pkg.deliveryDays} hari/minggu
                  </span>
                </div>

                {pkg.description && (
                  <p className="mt-1.5 text-sm text-slate-600">{pkg.description}</p>
                )}

                <p className="mt-2 text-xs text-slate-500">
                  Periode: {formatJakartaDate(pkg.weekStart)} – {formatJakartaDate(pkg.weekEnd)} (WIB)
                </p>

                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Menu &amp; Harga Dasar Sesi
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {pkg.packageDays.map((day) => (
                      <li
                        key={day.id}
                        className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5"
                      >
                        <span>
                          <strong className="font-medium">{formatDayOfWeek(day.dayOfWeek)}</strong>{' '}
                          · {formatMealSlot(day.mealSlot)} — {day.menuName}
                        </span>
                        <span className="shrink-0 font-medium text-slate-900">
                          {day.price > 0 ? `${formatRupiah(day.price)}/box` : 'Harga belum diatur'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex justify-end">
                <Link
                  href={`/packages/${pkg.id}`}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Pilih Hari &amp; Pesan
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
