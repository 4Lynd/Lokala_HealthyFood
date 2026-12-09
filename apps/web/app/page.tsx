'use client';

import Link from 'next/link';
import { useAuth } from './providers';

export default function HomePage() {
  const { user, isBootstrapping } = useAuth();

  if (isBootstrapping) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Memuat sesi...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">
          Langganan Healthy Food Mingguan Surakarta
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Pilih paket mingguan untuk makan siang (LUNCH) dan/atau makan malam (DINNER)
          hari Senin sampai Sabtu. Harga dan ongkos kirim dihitung transparan oleh server.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          {user ? (
            <>
              <Link
                href="/packages"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Lihat Paket Mingguan
              </Link>
              <Link
                href="/orders"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Pesanan Saya
              </Link>
              <Link
                href="/address"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Atur Alamat
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Masuk
              </Link>
              <Link
                href="/register"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Daftar Akun Baru
              </Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
