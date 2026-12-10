'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { AdminOrderItem } from '@lokala/shared';
import { buildGoogleMapsExternalUrl } from '@/components/google-map-picker';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatDeliveryFee,
  formatJakartaDate,
  formatJakartaDateTime,
  formatMealSlot,
  formatOrderDayStatus,
  formatOrderStatus,
  formatRupiah,
} from '@/lib/format';

type OrderStatus = AdminOrderItem['status'];

const ORDER_STATUS_OPTIONS: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'Semua Status Pesanan' },
  { value: 'PAID', label: 'Lunas (PAID)' },
  { value: 'PENDING_PAYMENT', label: 'Menunggu Pembayaran' },
  { value: 'EXPIRED', label: 'Kedaluwarsa (EXPIRED)' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
  { value: 'DRAFT', label: 'Draf' },
];

export default function AdminOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<'' | OrderStatus>('');
  const [weekStartFilter, setWeekStartFilter] = useState('');
  const [courierIdFilter, setCourierIdFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [invoiceFeedback, setInvoiceFeedback] = useState<string | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [downloadingOrderId, setDownloadingOrderId] = useState<string | null>(null);

  const couriersQuery = useQuery({
    queryKey: ['admin-couriers-list'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/users', {
        params: { query: { role: 'COURIER' } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar kurir').message);
      }
      return res.data;
    },
  });

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', statusFilter, weekStartFilter, courierIdFilter, appliedSearch],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/orders', {
        params: {
          query: {
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(weekStartFilter ? { weekStart: weekStartFilter } : {}),
            ...(courierIdFilter ? { courierId: courierIdFilter } : {}),
            ...(appliedSearch ? { search: appliedSearch } : {}),
          },
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar pesanan').message);
      }
      return res.data;
    },
  });

  const downloadInvoiceMutation = useMutation({
    mutationFn: async (orderId: string) => {
      setDownloadingOrderId(orderId);
      const res = await apiClient.GET('/api/v1/orders/{id}/invoice', {
        params: { path: { id: orderId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Nota belum tersedia untuk pesanan ini').message);
      }
      return res.data;
    },
    onSuccess: (inv) => {
      setDownloadingOrderId(null);
      setInvoiceError(null);
      setInvoiceFeedback(`Membuka PDF Nota ${inv.invoiceNo}...`);
      window.open(inv.signedUrl, '_blank', 'noopener,noreferrer');
    },
    onError: (err) => {
      setDownloadingOrderId(null);
      setInvoiceFeedback(null);
      setInvoiceError(err instanceof Error ? err.message : 'Gagal membuka PDF nota');
    },
  });

  const orders = ordersQuery.data ?? [];
  const couriers = couriersQuery.data ?? [];

  const handleResetFilters = () => {
    setStatusFilter('');
    setWeekStartFilter('');
    setCourierIdFilter('');
    setSearchInput('');
    setAppliedSearch('');
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-heading text-3xl font-semibold text-primary sm:text-4xl">
          Semua Pesanan Pelanggan
        </h1>
        <p className="mt-1.5 max-w-3xl text-base text-muted-foreground">
          Pantau pesanan lintas pelanggan, cek jarak lurus alamat dari lokasi dapur, rincian sesi
          Makan Siang &amp; Malam, kurir yang bertugas, serta unduh PDF nota pembayaran.
        </p>
      </div>

      {/* Filter Bar */}
      <Card className="border border-border bg-muted/60">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="filter-order-status"
                className="block text-xs font-semibold text-foreground"
              >
                Status Pesanan
              </label>
              <select
                id="filter-order-status"
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  if (
                    val === '' ||
                    val === 'PAID' ||
                    val === 'PENDING_PAYMENT' ||
                    val === 'EXPIRED' ||
                    val === 'CANCELLED' ||
                    val === 'DRAFT'
                  ) {
                    setStatusFilter(val);
                  }
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              >
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-week-start"
                className="block text-xs font-semibold text-foreground"
              >
                Minggu Mulai (Senin WIB)
              </label>
              <input
                id="filter-week-start"
                type="date"
                value={weekStartFilter}
                onChange={(e) => setWeekStartFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="filter-courier"
                className="block text-xs font-semibold text-foreground"
              >
                Kurir Bertugas
              </label>
              <select
                id="filter-courier"
                value={courierIdFilter}
                onChange={(e) => setCourierIdFilter(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              >
                <option value="">Semua Kurir</option>
                {couriers.map((courier) => (
                  <option key={courier.id} value={courier.id}>
                    {courier.email} {courier.isActive ? '' : '(Nonaktif)'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-search"
                className="block text-xs font-semibold text-foreground"
              >
                Cari Email / Nota / ID
              </label>
              <input
                id="filter-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="pelanggan@email / INV/..."
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-muted-foreground">
              Menampilkan <strong>{orders.length}</strong> pesanan sesuai filter.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm">
                Terapkan Pencarian
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                Reset Filter
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void ordersQuery.refetch()}
                disabled={ordersQuery.isFetching}
              >
                {ordersQuery.isFetching ? 'Memuat...' : 'Segarkan'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {invoiceFeedback && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {invoiceFeedback}
        </div>
      )}

      {invoiceError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {invoiceError}
        </div>
      )}

      {ordersQuery.isLoading && (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat daftar pesanan pelanggan...</p>
        </Card>
      )}

      {ordersQuery.isError && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
        >
          {ordersQuery.error instanceof Error
            ? ordersQuery.error.message
            : 'Gagal memuat daftar pesanan'}
        </div>
      )}

      {!ordersQuery.isLoading && orders.length === 0 && (
        <Card className="border border-border">
          <CardTitle className="text-xl text-primary">Tidak Ada Pesanan yang Cocok</CardTitle>
          <CardDescription>
            Belum ada pesanan untuk kombinasi filter yang dipilih. Ubah atau reset filter di atas.
          </CardDescription>
        </Card>
      )}

      {/* Kartu Daftar Pesanan */}
      <div className="space-y-5">
        {orders.map((order) => {
          const addr = order.customerAddress;
          const addrMapsUrl = addr
            ? buildGoogleMapsExternalUrl({
                latitude: addr.latitude,
                longitude: addr.longitude,
              })
            : null;

          return (
            <Card key={order.id} className="border border-border">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        order.status === 'PAID'
                          ? 'rounded-pill bg-pill px-3.5 py-1 text-xs font-semibold text-pill-foreground'
                          : order.status === 'PENDING_PAYMENT'
                            ? 'rounded-pill bg-amber-100 px-3.5 py-1 text-xs font-semibold text-amber-950'
                            : 'rounded-pill bg-muted px-3.5 py-1 text-xs font-semibold text-foreground'
                      }
                    >
                      {formatOrderStatus(order.status)}
                    </span>
                    {order.invoice && (
                      <span className="rounded-pill bg-muted px-3 py-1 font-mono text-xs font-semibold text-foreground">
                        {order.invoice.invoiceNo}
                      </span>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">#{order.id}</span>
                  </div>

                  <CardTitle className="pt-1 text-xl text-primary sm:text-2xl">
                    {order.customerEmail}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Paket: <strong className="text-foreground">{order.packageName}</strong> ·
                    Minggu {formatJakartaDate(order.weekStart)} – {formatJakartaDate(order.weekEnd)}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <p className="font-heading text-2xl font-semibold text-primary">
                    {formatRupiah(order.totalAmount)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Termasuk total ongkir {formatDeliveryFee(order.deliveryFee)} · Dibuat{' '}
                    {formatJakartaDateTime(order.createdAt)} WIB
                  </p>
                  {order.status === 'PAID' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={
                        downloadInvoiceMutation.isPending && downloadingOrderId === order.id
                      }
                      onClick={() => downloadInvoiceMutation.mutate(order.id)}
                    >
                      {downloadInvoiceMutation.isPending && downloadingOrderId === order.id
                        ? 'Menyiapkan Nota...'
                        : 'Unduh PDF Nota'}
                    </Button>
                  )}
                </div>
              </div>

              {/* Informasi Alamat & Jarak Otomatis dari Dapur + Pembayaran */}
              <div className="grid grid-cols-1 gap-4 pt-1 lg:grid-cols-12">
                <div className="space-y-1.5 rounded-2xl border border-border bg-muted/50 p-4 text-sm lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">
                      Alamat Pengantaran &amp; Jarak dari Dapur
                    </p>
                    {addr && addr.distanceKm !== null && (
                      <Badge tone="pill">{addr.distanceKm} km dari dapur</Badge>
                    )}
                  </div>

                  {addr ? (
                    <>
                      <p className="text-foreground">
                        <strong>{addr.label}:</strong> {addr.street}, {addr.city} {addr.postalCode}
                      </p>
                      {addr.note && (
                        <p className="text-xs text-muted-foreground">
                          Patokan kurir: <strong className="text-foreground">{addr.note}</strong>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-xs text-muted-foreground">
                          {addr.latitude.toFixed(6)}, {addr.longitude.toFixed(6)}
                        </span>
                        {addrMapsUrl && (
                          <a
                            href={addrMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center rounded-pill border border-primary px-3.5 py-1 text-xs font-semibold text-primary no-underline hover:bg-pill"
                          >
                            Buka Titik di Google Maps
                          </a>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-amber-950">
                      Pelanggan belum memiliki alamat default tersimpan.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-2xl border border-border bg-muted/50 p-4 text-sm lg:col-span-5">
                  <p className="font-semibold text-foreground">Status Pembayaran</p>
                  {order.payment ? (
                    <>
                      <p className="text-foreground">
                        Metode <strong>{order.payment.method}</strong> · Status{' '}
                        <strong>{order.payment.status}</strong>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Nominal tercatat: {formatRupiah(order.payment.amount)}
                        {order.payment.paidAt
                          ? ` · Lunas ${formatJakartaDateTime(order.payment.paidAt)} WIB`
                          : ''}
                      </p>
                      {order.payment.providerRef && (
                        <p className="font-mono text-xs text-muted-foreground">
                          Ref: {order.payment.providerRef}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Pelanggan belum memilih metode pembayaran (QRIS / Virtual Account).
                    </p>
                  )}
                </div>
              </div>

              {/* Rincian Sesi OrderDays */}
              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Rincian Sesi Pengantaran ({order.orderDays.length} sesi)
                </p>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {order.orderDays.map((od) => (
                    <div
                      key={od.id}
                      className="space-y-1 rounded-2xl border border-border bg-background p-3.5 text-xs sm:text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {formatDayOfWeek(od.dayOfWeek)} ({od.date}) ·{' '}
                          {od.mealSlot === 'LUNCH' ? 'Siang' : 'Malam'}
                        </span>
                        <span className="rounded-pill bg-pill px-2.5 py-0.5 text-xs font-semibold text-pill-foreground">
                          {formatOrderDayStatus(od.status)}
                        </span>
                      </div>

                      <p className="text-muted-foreground">
                        <strong>{od.quantity} box</strong> × {formatRupiah(od.dayPrice)} + Ongkir{' '}
                        {formatDeliveryFee(od.deliveryFee)} ({formatMealSlot(od.mealSlot)})
                      </p>

                      {od.note && (
                        <p className="text-foreground">
                          Catatan dapur: <strong className="font-bold">{od.note}</strong>
                        </p>
                      )}

                      <p className="text-xs text-muted-foreground">
                        Kurir bertugas:{' '}
                        <strong className="text-foreground">
                          {od.courierEmail ?? 'Belum ditugaskan'}
                        </strong>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
