'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, Card, CardDescription, CardFooter, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { extractApiError, formatRupiah, todayJakartaDateString } from '@/lib/format';

const QUICK_MODULES = [
  {
    step: '1',
    title: 'Lokasi Dapur, Ongkir & Jadwal',
    description:
      'Tentukan titik pin dapur di Surakarta, atur tarif ongkir per km di atas 10 km, uji simulasi jarak otomatis, dan atur jam kerja 2 sesi.',
    href: '/admin/settings',
    cta: 'Buka Pengaturan',
  },
  {
    step: '2',
    title: 'Paket & Menu Mingguan',
    description:
      'Susun paket Senin–Sabtu, tetapkan harga sesi Makan Siang & Malam beserta item per box, dan publikasikan atau tutup pemesanan.',
    href: '/admin/packages',
    cta: 'Kelola Paket',
  },
  {
    step: '3',
    title: 'Semua Pesanan & Nota',
    description:
      'Pantau pesanan pelanggan lintas minggu, cek jarak alamat dari dapur, status pembayaran, kurir bertugas, dan unduh PDF nota.',
    href: '/admin/orders',
    cta: 'Lihat Pesanan',
  },
  {
    step: '4',
    title: 'Penugasan Kurir per Sesi',
    description:
      'Kelompokkan pengantaran otomatis berdasarkan jarak dari lokasi dapur dan kapasitas kurir, atau pindahkan kurir secara manual.',
    href: '/admin/assignments',
    cta: 'Atur Penugasan',
  },
  {
    step: '5',
    title: 'Persetujuan & Proses Refund',
    description:
      'Tinjau pengajuan pembatalan per sesi, setujui atau tolak dengan alasan, dan catat nomor referensi transfer manual (nota RFD).',
    href: '/admin/refunds',
    cta: 'Kelola Refund',
  },
  {
    step: '6',
    title: 'Akun Tim & Audit Log',
    description:
      'Tambah akun Admin, Chef, Kurir, atau Pelanggan, nonaktifkan akun, reset password, dan pantau jejak audit perubahan sistem.',
    href: '/admin/users',
    cta: 'Kelola Akun',
  },
];

export default function AdminOverviewPage() {
  const todayWib = todayJakartaDateString();
  const [selectedDate, setSelectedDate] = useState<string>(todayWib);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview', selectedDate],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/overview', {
        params: {
          query: selectedDate ? { date: selectedDate } : undefined,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat ringkasan dashboard').message);
      }
      return res.data;
    },
  });

  const data = overviewQuery.data;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-3xl font-semibold text-primary sm:text-4xl">
            Ringkasan &amp; Laporan Operasional
          </h1>
          <p className="mt-1.5 text-base text-muted-foreground">
            Ikhtisar pendapatan, pesanan, antrean produksi/antar per sesi (WIB), dan kesiapan sistem.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label
              htmlFor="overview-date"
              className="block text-xs font-semibold text-foreground"
            >
              Tanggal Produksi &amp; Antar (WIB)
            </label>
            <input
              id="overview-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || todayWib)}
              className="mt-1 min-h-[44px] rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedDate(todayWib)}
          >
            Hari Ini (WIB)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void overviewQuery.refetch()}
            disabled={overviewQuery.isFetching}
          >
            {overviewQuery.isFetching ? 'Memuat...' : 'Segarkan'}
          </Button>
        </div>
      </div>

      {overviewQuery.isLoading && (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat ringkasan laporan operasional...</p>
        </Card>
      )}

      {overviewQuery.isError && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
        >
          {overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Gagal memuat ringkasan dashboard'}
        </div>
      )}

      {data && (
        <>
          {/* Banner Pengingat Kesiapan Dapur, Ongkir & Antrean Refund */}
          {(!data.readiness.depotConfigured ||
            !data.readiness.depotInSurakarta ||
            data.readiness.deliveryFeeNeedsAttention ||
            data.pendingRefundRequests > 0 ||
            data.approvedRefundsAwaitingProcess > 0) && (
            <section aria-label="Pengingat operasional penting" className="space-y-3">
              {(!data.readiness.depotConfigured || !data.readiness.depotInSurakarta) && (
                <div className="flex flex-col justify-between gap-3 rounded-card border border-amber-300 bg-amber-50 p-5 text-amber-950 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <p className="font-heading text-lg font-semibold text-amber-950">
                      Perhatian: Titik Lokasi Dapur Belum Berada di Surakarta
                    </p>
                    <p className="text-sm leading-relaxed text-amber-900">
                      {data.readiness.depotConfigured
                        ? `Lokasi dapur saat ini tercatat sebagai "${data.readiness.depotName ?? 'Dapur'}" (${data.readiness.depotAddress ?? 'koordinat di luar Surakarta'}). Pindahkan pin dapur ke lokasi dapur Surakarta agar perhitungan jarak otomatis dan ongkir pelanggan akurat.`
                        : 'Koordinat lokasi dapur (depot) belum diatur. Sistem memerlukan titik dapur untuk menghitung jarak pengantaran dan ongkir otomatis.'}
                    </p>
                  </div>
                  <ButtonLink
                    href="/admin/settings"
                    variant="default"
                    size="sm"
                    className="shrink-0 self-start sm:self-center"
                  >
                    Atur Lokasi Dapur
                  </ButtonLink>
                </div>
              )}

              {data.readiness.deliveryFeeNeedsAttention && (
                <div className="flex flex-col justify-between gap-3 rounded-card border border-amber-300 bg-amber-50 p-5 text-amber-950 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <p className="font-heading text-lg font-semibold text-amber-950">
                      Pengingat: Tarif Ongkir di Atas {data.readiness.freeDeliveryRadiusKm} km Masih
                      Rp 0 / km
                    </p>
                    <p className="text-sm leading-relaxed text-amber-900">
                      Pelanggan di luar radius gratis {data.readiness.freeDeliveryRadiusKm} km saat
                      ini belum dikenai biaya ongkir tambahan. Tentukan tarif rupiah per km di
                      halaman pengaturan.
                    </p>
                  </div>
                  <ButtonLink
                    href="/admin/settings"
                    variant="outline"
                    size="sm"
                    className="shrink-0 self-start sm:self-center"
                  >
                    Atur Tarif Ongkir
                  </ButtonLink>
                </div>
              )}

              {(data.pendingRefundRequests > 0 || data.approvedRefundsAwaitingProcess > 0) && (
                <div className="flex flex-col justify-between gap-3 rounded-card border border-primary/30 bg-pill p-5 text-pill-foreground sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <p className="font-heading text-lg font-semibold text-foreground">
                      Antrean Refund Menunggu Tindakan Admin
                    </p>
                    <p className="text-sm text-foreground">
                      Terdapat <strong>{data.pendingRefundRequests}</strong> pengajuan baru (
                      <code className="rounded bg-card px-1.5 py-0.5 text-xs">REQUESTED</code>) dan{' '}
                      <strong>{data.approvedRefundsAwaitingProcess}</strong> refund disetujui yang
                      menunggu pencatatan transfer manual.
                    </p>
                  </div>
                  <ButtonLink
                    href="/admin/refunds"
                    variant="default"
                    size="sm"
                    className="shrink-0 self-start sm:self-center"
                  >
                    Tinjau Refund
                  </ButtonLink>
                </div>
              )}
            </section>
          )}

          {/* Kartu Ringkasan Keuangan */}
          <section aria-labelledby="financial-heading" className="space-y-4">
            <h2
              id="financial-heading"
              className="font-heading text-2xl font-semibold text-primary sm:text-[28px]"
            >
              Ringkasan Pendapatan &amp; Pesanan
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="border border-border">
                <span className="text-sm font-medium text-muted-foreground">
                  Pendapatan Kotor (Lunas)
                </span>
                <p className="font-heading text-2xl font-semibold text-primary sm:text-3xl">
                  {formatRupiah(data.financials.grossPaidRevenue)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Dari {data.ordersByStatus.paid} pesanan berstatus PAID
                </p>
              </Card>

              <Card className="border border-border">
                <span className="text-sm font-medium text-muted-foreground">
                  Pendapatan Bersih
                </span>
                <p className="font-heading text-2xl font-semibold text-foreground sm:text-3xl">
                  {formatRupiah(data.financials.netRevenue)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Setelah dikurangi refund disetujui/selesai
                </p>
              </Card>

              <Card className="border border-border">
                <span className="text-sm font-medium text-muted-foreground">
                  Total Ongkir Terkumpul
                </span>
                <p className="font-heading text-2xl font-semibold text-foreground sm:text-3xl">
                  {formatRupiah(data.financials.totalDeliveryFeePaid)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Gratis s/d {data.readiness.freeDeliveryRadiusKm} km ·{' '}
                  {formatRupiah(data.readiness.deliveryFeePerKm)}/km di atasnya
                </p>
              </Card>

              <Card className="border border-border">
                <span className="text-sm font-medium text-muted-foreground">
                  Total Nilai Refund
                </span>
                <p className="font-heading text-2xl font-semibold text-foreground sm:text-3xl">
                  {formatRupiah(data.financials.totalRefundedAmount)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {data.pendingRefundRequests} menunggu persetujuan
                </p>
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Total Pesanan</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-foreground">
                  {data.ordersByStatus.total}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-pill p-4">
                <p className="text-xs font-semibold text-pill-foreground">Lunas (PAID)</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                  {data.ordersByStatus.paid}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Menunggu Bayar</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-foreground">
                  {data.ordersByStatus.pendingPayment}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Kedaluwarsa</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-foreground">
                  {data.ordersByStatus.expired}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Paket Aktif</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                  {data.publishedPackagesCount}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Kurir Aktif</p>
                <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                  {data.activeCouriersCount}
                </p>
              </div>
            </div>
          </section>

          {/* Rekap Box Sesi Siang & Malam Tanggal Terpilih */}
          <section
            aria-labelledby="daily-boxes-heading"
            className="rounded-card bg-muted p-5 sm:p-7"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Badge tone="pill">Jadwal Produksi &amp; Antar · {data.date} (WIB)</Badge>
                <h2
                  id="daily-boxes-heading"
                  className="mt-2 font-heading text-2xl font-semibold text-primary sm:text-[28px]"
                >
                  Rekap Box Sesi Siang &amp; Malam
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Hanya menghitung pesanan berstatus <strong>PAID</strong> yang tidak dibatalkan.
                </p>
              </div>
              <ButtonLink href="/admin/assignments" variant="default" size="sm">
                Kelola Penugasan Kurir
              </ButtonLink>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="border border-border">
                <Badge tone="pill" className="self-start">
                  Makan Siang (LUNCH)
                </Badge>
                <p className="font-heading text-3xl font-semibold text-primary">
                  {data.todayBoxes.lunchBoxes} box
                </p>
                <p className="text-sm text-muted-foreground">
                  {data.todayBoxes.lunchStops} titik pengantaran (stop)
                </p>
              </Card>

              <Card className="border border-border">
                <Badge tone="pill" className="self-start">
                  Makan Malam (DINNER)
                </Badge>
                <p className="font-heading text-3xl font-semibold text-primary">
                  {data.todayBoxes.dinnerBoxes} box
                </p>
                <p className="text-sm text-muted-foreground">
                  {data.todayBoxes.dinnerStops} titik pengantaran (stop)
                </p>
              </Card>

              <Card className="border border-primary/25 bg-pill text-pill-foreground">
                <Badge tone="accent" className="self-start">
                  Total Hari Terpilih
                </Badge>
                <p className="font-heading text-3xl font-semibold text-foreground">
                  {data.todayBoxes.totalBoxes} box
                </p>
                <p className="text-sm text-pill-foreground">
                  Total {data.todayBoxes.totalStops} stop lintas 2 sesi
                </p>
              </Card>
            </div>
          </section>
        </>
      )}

      {/* Pintasan Modul Operasional (gaya kartu Cara Kerjanya di Landing) */}
      <section aria-labelledby="shortcuts-heading" className="space-y-4">
        <h2
          id="shortcuts-heading"
          className="font-heading text-2xl font-semibold text-primary sm:text-[28px]"
        >
          Modul Operasional Admin
        </h2>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {QUICK_MODULES.map((mod) => (
            <Card key={mod.href} className="border border-border">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-foreground">
                {mod.step}
              </span>
              <CardTitle>{mod.title}</CardTitle>
              <CardDescription className="text-sm sm:text-base">{mod.description}</CardDescription>
              <CardFooter>
                <ButtonLink href={mod.href} variant="outline" size="sm">
                  {mod.cta}
                </ButtonLink>
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
