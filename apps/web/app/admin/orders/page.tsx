'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { AdminOrderStatusGroup } from '@lokala/shared';
import { buildGoogleMapsExternalUrl } from '@/components/google-map-picker';
import { SPRING_TAB, TabPanelTransition } from '@/components/motion/primitives';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient, getAccessToken } from '@/lib/api-client';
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

const ORDER_TABS: Array<{ id: AdminOrderStatusGroup; label: string }> = [
  { id: 'NEW', label: 'Pesanan Baru' },
  { id: 'APPROVED', label: 'Pesanan Disetujui' },
  { id: 'CANCELLED', label: 'Pesanan Dibatalkan' },
];

export default function AdminOrdersPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminOrderStatusGroup>('NEW');
  const [weekStartFilter, setWeekStartFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [downloadingOrderId, setDownloadingOrderId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [onlyAwaitingVerification, setOnlyAwaitingVerification] = useState(false);
  const [proofPreview, setProofPreview] = useState<{ orderId: string; url: string } | null>(null);
  const [loadingProofOrderId, setLoadingProofOrderId] = useState<string | null>(null);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', activeTab, weekStartFilter, appliedSearch, onlyAwaitingVerification],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/orders', {
        params: {
          query: {
            statusGroup: activeTab,
            ...(weekStartFilter ? { weekStart: weekStartFilter } : {}),
            ...(appliedSearch ? { search: appliedSearch } : {}),
            ...(onlyAwaitingVerification ? { paymentStatus: 'AWAITING_VERIFICATION' } : {}),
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
      setActionError(null);
      setActionFeedback(`Membuka PDF Nota ${inv.invoiceNo}...`);
      window.open(inv.signedUrl, '_blank', 'noopener,noreferrer');
    },
    onError: (err) => {
      setDownloadingOrderId(null);
      setActionFeedback(null);
      setActionError(err instanceof Error ? err.message : 'Gagal membuka PDF nota');
    },
  });

  const deleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await apiClient.DELETE('/api/v1/admin/orders/{id}', {
        params: { path: { id: orderId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menghapus pesanan').message);
      }
      return res.data;
    },
    onSuccess: async (deleted) => {
      setConfirmDeleteOrderId(null);
      setActionError(null);
      setActionFeedback(`Pesanan #${deleted.id} berhasil dihapus.`);
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err) => {
      setActionFeedback(null);
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus pesanan');
    },
  });

  const confirmPaymentMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await apiClient.POST('/api/v1/admin/orders/{id}/payment/confirm', {
        params: { path: { id: orderId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal mengonfirmasi pembayaran').message);
      }
      return res.data;
    },
    onSuccess: async (confirmed) => {
      setActionError(null);
      setActionFeedback(
        `Pembayaran pesanan #${confirmed.orderId} dikonfirmasi lunas. Nota ${confirmed.invoiceNo} terbit.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err) => {
      setActionFeedback(null);
      setActionError(err instanceof Error ? err.message : 'Gagal mengonfirmasi pembayaran');
    },
  });

  const rejectPaymentMutation = useMutation({
    mutationFn: async ({ orderId, reason }: { orderId: string; reason: string }) => {
      const res = await apiClient.POST('/api/v1/admin/orders/{id}/payment/reject', {
        params: { path: { id: orderId } },
        body: { reason },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menolak bukti pembayaran').message);
      }
      return res.data;
    },
    onSuccess: async (rejected) => {
      setRejectingOrderId(null);
      setRejectReason('');
      setActionError(null);
      setActionFeedback(
        `Bukti pembayaran pesanan #${rejected.orderId} ditolak. Pelanggan dapat mengunggah ulang.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err) => {
      setActionFeedback(null);
      setActionError(err instanceof Error ? err.message : 'Gagal menolak bukti pembayaran');
    },
  });

  const handleViewProof = async (orderId: string) => {
    setLoadingProofOrderId(orderId);
    setActionError(null);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/v1/orders/${encodeURIComponent(orderId)}/payment/proof`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        throw new Error('Gagal memuat gambar bukti transfer');
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setProofPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { orderId, url: nextUrl };
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memuat bukti transfer');
    } finally {
      setLoadingProofOrderId(null);
    }
  };

  const orders = ordersQuery.data ?? [];

  const handleTabChange = (tab: AdminOrderStatusGroup) => {
    setActiveTab(tab);
    setConfirmDeleteOrderId(null);
    setRejectingOrderId(null);
    setRejectReason('');
    if (tab !== 'NEW') {
      setOnlyAwaitingVerification(false);
    }
    setActionError(null);
    setActionFeedback(null);
  };

  const handleResetFilters = () => {
    setWeekStartFilter('');
    setSearchInput('');
    setAppliedSearch('');
    setOnlyAwaitingVerification(false);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Semua Pesanan Pelanggan"
        description="Pantau pesanan lintas pelanggan, cek jarak lurus alamat dari lokasi dapur, rincian sesi Makan Siang & Malam, kurir yang bertugas, serta unduh PDF nota pembayaran."
      />

      {/* Kotak Filter + 3 Tab Pilihan */}
      <Card className="border border-border bg-muted/60">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
          }}
          className="space-y-4"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex-1">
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

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <Button type="submit" size="sm" className="min-h-[44px]">
                Terapkan Pencarian
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                onClick={handleResetFilters}
              >
                Reset Filter
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                onClick={() => void ordersQuery.refetch()}
                disabled={ordersQuery.isFetching}
              >
                {ordersQuery.isFetching ? 'Memuat...' : 'Segarkan'}
              </Button>
            </div>
          </div>

          {/* 3 Tab Pilihan: Kiri Baru, Tengah Disetujui, Kanan Dibatalkan */}
          <div
            role="tablist"
            aria-label="Kategori status pesanan"
            className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-1.5 sm:grid-cols-3"
          >
            {ORDER_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabChange(tab.id)}
                  className={
                    isActive
                      ? 'relative min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors'
                      : 'relative min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/60'
                  }
                >
                  {isActive && (
                    <motion.span
                      layoutId="admin-orders-tab-indicator"
                      transition={SPRING_TAB}
                      className="absolute inset-0 rounded-xl bg-primary shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Menampilkan <strong>{orders.length}</strong> pesanan sesuai filter.
            </p>
            {activeTab === 'NEW' && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={onlyAwaitingVerification}
                  onChange={(e) => setOnlyAwaitingVerification(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                />
                <span>Hanya Menunggu Verifikasi Bukti Transfer</span>
              </label>
            )}
          </div>
        </form>
      </Card>

      {actionFeedback && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {actionFeedback}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {actionError}
        </div>
      )}

      <TabPanelTransition tabKey={activeTab} className="space-y-4">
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
                  {order.status === 'PENDING_PAYMENT' && order.payment && (
                    <div className="flex flex-col items-start gap-2 pt-1 sm:items-end">
                      <p className="text-xs font-medium text-foreground">
                        Nominal Transfer:{' '}
                        <strong className="font-mono">{formatRupiah(order.payment.payableAmount)}</strong>
                        {order.payment.uniqueCode !== null && ` (kode unik ${order.payment.uniqueCode})`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {order.payment.hasProof && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={loadingProofOrderId === order.id}
                            onClick={() => void handleViewProof(order.id)}
                          >
                            {loadingProofOrderId === order.id ? 'Memuat Bukti...' : 'Lihat Bukti'}
                          </Button>
                        )}
                        {order.payment.status === 'AWAITING_VERIFICATION' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              disabled={confirmPaymentMutation.isPending}
                              onClick={() => confirmPaymentMutation.mutate(order.id)}
                            >
                              {confirmPaymentMutation.isPending ? 'Memproses...' : 'Konfirmasi Lunas'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={rejectPaymentMutation.isPending}
                              onClick={() => {
                                setRejectingOrderId(order.id);
                                setRejectReason('');
                              }}
                            >
                              Tolak Bukti
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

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

                  {activeTab === 'CANCELLED' &&
                    (order.status === 'CANCELLED' || order.status === 'EXPIRED') &&
                    (confirmDeleteOrderId === order.id ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs font-medium text-red-900">
                          Hapus permanen?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          className="bg-red-700 text-white hover:bg-red-800"
                          disabled={deleteOrderMutation.isPending}
                          onClick={() => deleteOrderMutation.mutate(order.id)}
                        >
                          {deleteOrderMutation.isPending ? 'Menghapus...' : 'Ya, Hapus'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deleteOrderMutation.isPending}
                          onClick={() => setConfirmDeleteOrderId(null)}
                        >
                          Batal
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-red-300 text-red-800 hover:bg-red-50"
                        onClick={() => setConfirmDeleteOrderId(order.id)}
                      >
                        Hapus Pesanan
                      </Button>
                    ))}
                </div>
              </div>

              {proofPreview?.orderId === order.id && (
                <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Pratinjau Bukti Transfer
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(proofPreview.url);
                        setProofPreview(null);
                      }}
                      className="text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Tutup
                    </button>
                  </div>
                  <img
                    src={proofPreview.url}
                    alt={`Bukti transfer pesanan ${order.id}`}
                    className="max-h-96 rounded-lg border border-border object-contain"
                  />
                </div>
              )}

              {rejectingOrderId === order.id && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Alasan penolakan (mis. nominal tidak sesuai)"
                    className="min-w-[240px] flex-1 rounded-lg border border-border bg-white px-3 py-1.5 text-sm text-foreground"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="bg-red-700 text-white hover:bg-red-800"
                    disabled={rejectPaymentMutation.isPending || rejectReason.trim().length < 3}
                    onClick={() =>
                      rejectPaymentMutation.mutate({
                        orderId: order.id,
                        reason: rejectReason.trim(),
                      })
                    }
                  >
                    {rejectPaymentMutation.isPending ? 'Mengirim...' : 'Kirim Penolakan'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRejectingOrderId(null);
                      setRejectReason('');
                    }}
                  >
                    Batal
                  </Button>
                </div>
              )}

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
      </TabPanelTransition>
    </div>
  );
}
