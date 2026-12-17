'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { orderDayDateString } from '@lokala/shared';
import { SPRING_TAB, TabPanelTransition } from '@/components/motion/primitives';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient, type paths } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatJakartaDateTime,
  formatMealSlot,
  formatRefundStatus,
  formatRupiah,
} from '@/lib/format';

type RefundListItem =
  paths['/api/v1/admin/refunds']['get']['responses']['200']['content']['application/json'][number];

const STATUS_TABS: Array<{ value: '' | RefundListItem['status']; label: string }> = [
  { value: '', label: 'Semua' },
  { value: 'REQUESTED', label: 'Menunggu Persetujuan' },
  { value: 'APPROVED', label: 'Siap Transfer Manual' },
  { value: 'REFUNDED', label: 'Selesai Dikembalikan' },
  { value: 'REJECTED', label: 'Ditolak' },
];

export default function AdminRefundsPage() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'' | RefundListItem['status']>('');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [rejectOpenId, setRejectOpenId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [referenceNumbers, setReferenceNumbers] = useState<Record<string, string>>({});
  const [activeRefundId, setActiveRefundId] = useState<string | null>(null);

  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refundsQuery = useQuery({
    queryKey: ['admin-refunds'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/refunds');
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar refund').message);
      }
      return res.data;
    },
  });

  const actionMutation = useMutation({
    mutationFn: async (args: {
      refundId: string;
      action: 'APPROVE' | 'REJECT' | 'PROCESS';
      adminNote?: string | null;
      rejectionReason?: string | null;
      referenceNumber?: string | null;
    }) => {
      setActiveRefundId(args.refundId);
      const res = await apiClient.PATCH('/api/v1/admin/refunds', {
        body: {
          refundId: args.refundId,
          action: args.action,
          adminNote: args.adminNote ?? null,
          rejectionReason: args.rejectionReason ?? null,
          referenceNumber: args.referenceNumber ?? null,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memproses tindakan refund').message);
      }
      return res.data;
    },
    onSuccess: async (result) => {
      setActiveRefundId(null);
      setErrorMessage(null);
      setRejectOpenId(null);
      if (result.action === 'APPROVE') {
        setBannerMessage(
          'Pengajuan pembatalan disetujui. Hari pesanan resmi dibatalkan dan refund siap ditransfer manual.',
        );
      } else if (result.action === 'REJECT') {
        setBannerMessage(
          'Pengajuan pembatalan ditolak. Sesi pesanan dikembalikan ke jadwal produksi aktif.',
        );
      } else {
        setBannerMessage(
          `Refund berhasil diproses. Nomor nota pembatalan terbit: ${result.rfdNo ?? '-'}.`,
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-refunds'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
      ]);
    },
    onError: (err) => {
      setActiveRefundId(null);
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memproses tindakan refund');
    },
  });

  const allRefunds = refundsQuery.data ?? [];
  const filteredRefunds = statusFilter
    ? allRefunds.filter((r) => r.status === statusFilter)
    : allRefunds;

  const handleRejectSubmit = (refundId: string) => {
    const reason = (rejectReasons[refundId] ?? '').trim();
    if (!reason) {
      setErrorMessage('Alasan penolakan wajib diisi sebelum menolak pengajuan pembatalan.');
      return;
    }
    actionMutation.mutate({
      refundId,
      action: 'REJECT',
      rejectionReason: reason,
      adminNote: (adminNotes[refundId] ?? '').trim() || null,
    });
  };

  const handleProcessSubmit = (refundId: string) => {
    const refNo = (referenceNumbers[refundId] ?? '').trim();
    if (!refNo) {
      setErrorMessage(
        'Nomor referensi bukti transfer manual wajib diisi untuk menerbitkan nota RFD.',
      );
      return;
    }
    actionMutation.mutate({
      refundId,
      action: 'PROCESS',
      referenceNumber: refNo,
      adminNote: (adminNotes[refundId] ?? '').trim() || null,
    });
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Kelola Pembatalan & Refund"
        description={
          <>
            Tinjau pengajuan pembatalan per sesi sebelum batas waktu masak, setujui atau tolak
            dengan alasan, lalu catat nomor referensi transfer manual untuk menerbitkan nota kredit{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">
              RFD/YYYY/MM/NNNNNN
            </code>
            .
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refundsQuery.refetch()}
            disabled={refundsQuery.isFetching}
          >
            {refundsQuery.isFetching ? 'Memuat...' : 'Segarkan'}
          </Button>
        }
      />

      {/* Filter Tab Pill */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter status refund">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.value;
          const count = tab.value
            ? allRefunds.filter((r) => r.status === tab.value).length
            : allRefunds.length;
          return (
            <button
              key={tab.label}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusFilter(tab.value)}
              className={
                active
                  ? 'relative inline-flex min-h-[44px] items-center gap-2 rounded-pill border-2 border-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors'
                  : 'relative inline-flex min-h-[44px] items-center gap-2 rounded-pill border-2 border-primary bg-card px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-pill/60'
              }
            >
              {active && (
                <motion.span
                  layoutId="admin-refunds-tab-indicator"
                  transition={SPRING_TAB}
                  className="absolute inset-0 rounded-pill bg-primary"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
              <span
                className={
                  active
                    ? 'relative z-10 rounded-pill bg-card px-2 py-0.5 text-xs font-bold text-primary'
                    : 'relative z-10 rounded-pill bg-pill px-2 py-0.5 text-xs font-bold text-pill-foreground'
                }
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {bannerMessage && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {bannerMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {errorMessage}
        </div>
      )}

      <TabPanelTransition tabKey={statusFilter || 'ALL'} className="space-y-4">
        {refundsQuery.isLoading && (
          <Card className="border border-border">
            <p className="text-sm text-muted-foreground">Memuat daftar pengajuan refund...</p>
          </Card>
        )}

        {refundsQuery.isError && (
          <div
            role="alert"
            className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
          >
            {refundsQuery.error instanceof Error
              ? refundsQuery.error.message
              : 'Gagal memuat daftar refund'}
          </div>
        )}

        {!refundsQuery.isLoading && filteredRefunds.length === 0 && (
          <Card className="border border-border">
            <CardTitle className="text-xl text-primary">Tidak Ada Data Refund</CardTitle>
            <CardDescription>
              Belum ada pengajuan pembatalan untuk filter status yang dipilih.
            </CardDescription>
          </Card>
        )}

        <div className="space-y-4">
        {filteredRefunds.map((refund) => {
          const isBusy = actionMutation.isPending && activeRefundId === refund.id;
          const sessionDateWib = orderDayDateString(
            new Date(refund.orderDay.order.weekStart),
            refund.orderDay.dayOfWeek,
          );

          return (
            <Card key={refund.id} className="border border-border">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        refund.status === 'REQUESTED'
                          ? 'rounded-pill bg-amber-100 px-3.5 py-1 text-xs font-semibold text-amber-950'
                          : refund.status === 'APPROVED'
                            ? 'rounded-pill bg-accent px-3.5 py-1 text-xs font-semibold text-accent-foreground'
                            : refund.status === 'REFUNDED'
                              ? 'rounded-pill bg-pill px-3.5 py-1 text-xs font-semibold text-pill-foreground'
                              : 'rounded-pill bg-red-100 px-3.5 py-1 text-xs font-semibold text-red-900'
                      }
                    >
                      {formatRefundStatus(refund.status)}
                    </span>
                    {refund.rfdNo && (
                      <span className="rounded-pill bg-muted px-3 py-1 font-mono text-xs font-semibold text-foreground">
                        {refund.rfdNo}
                      </span>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">
                      Order #{refund.orderDay.order.id.slice(0, 10)}
                    </span>
                  </div>

                  <CardTitle className="pt-1 text-xl text-primary">{refund.user.email}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Sesi dibatalkan:{' '}
                    <strong className="text-foreground">
                      {formatDayOfWeek(refund.orderDay.dayOfWeek)} ({sessionDateWib}) ·{' '}
                      {formatMealSlot(refund.orderDay.mealSlot)} · {refund.orderDay.quantity} box
                    </strong>
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="font-heading text-2xl font-semibold text-primary">
                    {formatRupiah(refund.amount)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Diajukan {formatJakartaDateTime(refund.createdAt)} WIB
                  </p>
                  {refund.processedAt && (
                    <p className="text-xs font-medium text-pill-foreground">
                      Diproses {formatJakartaDateTime(refund.processedAt)} WIB
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                <div className="rounded-2xl border border-border bg-muted/50 p-3.5">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Alasan Pembatalan / Catatan
                  </p>
                  <p className="mt-1 font-medium text-foreground">
                    {refund.reason ?? 'Tidak ada alasan tertulis dari pelanggan'}
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-muted/50 p-3.5">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Jejak Pemrosesan Admin
                  </p>
                  <p className="mt-1 text-foreground">
                    Admin: <strong>{refund.admin ? refund.admin.email : 'Belum ditangani'}</strong>
                  </p>
                  {refund.gatewayRef && (
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      Referensi Transfer Manual: {refund.gatewayRef}
                    </p>
                  )}
                </div>
              </div>

              {/* Aksi untuk status REQUESTED */}
              {refund.status === 'REQUESTED' && (
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label
                        htmlFor={`note-${refund.id}`}
                        className="block text-xs font-semibold text-foreground"
                      >
                        Catatan Internal Admin (Opsional)
                      </label>
                      <input
                        id={`note-${refund.id}`}
                        type="text"
                        value={adminNotes[refund.id] ?? ''}
                        onChange={(e) =>
                          setAdminNotes((prev) => ({ ...prev, [refund.id]: e.target.value }))
                        }
                        placeholder="Contoh: Disetujui sebelum batas masak 12 jam"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          actionMutation.mutate({
                            refundId: refund.id,
                            action: 'APPROVE',
                            adminNote: (adminNotes[refund.id] ?? '').trim() || null,
                          })
                        }
                      >
                        {isBusy ? 'Memproses...' : 'Setujui Refund'}
                      </Button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setRejectOpenId((prev) => (prev === refund.id ? null : refund.id))
                        }
                        className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-red-700 bg-transparent px-4 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
                      >
                        {rejectOpenId === refund.id ? 'Batal Tolak' : 'Tolak Pengajuan'}
                      </button>
                    </div>
                  </div>

                  {rejectOpenId === refund.id && (
                    <div className="space-y-2 rounded-2xl border border-red-300 bg-red-50 p-4">
                      <label
                        htmlFor={`reject-reason-${refund.id}`}
                        className="block text-xs font-semibold text-red-950"
                      >
                        Alasan Penolakan (Wajib Diisi)
                      </label>
                      <input
                        id={`reject-reason-${refund.id}`}
                        type="text"
                        value={rejectReasons[refund.id] ?? ''}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({ ...prev, [refund.id]: e.target.value }))
                        }
                        placeholder="Contoh: Permintaan dibatalkan atas konfirmasi ulang pelanggan"
                        className="w-full rounded-xl border border-red-300 bg-white px-3.5 py-2 text-sm text-foreground"
                      />
                      <div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRejectSubmit(refund.id)}
                          className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-red-700 bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          {isBusy ? 'Menolak...' : 'Konfirmasi Tolak Refund'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Aksi untuk status APPROVED -> PROCESS Manual */}
              {refund.status === 'APPROVED' && (
                <div className="space-y-3 rounded-2xl border border-primary/30 bg-pill/60 p-4">
                  <Badge tone="accent">Langkah Akhir · Transfer Pengembalian Dana Manual</Badge>
                  <p className="text-xs text-foreground sm:text-sm">
                    Masukkan nomor referensi bukti transfer bank/e-wallet sebesar{' '}
                    <strong>{formatRupiah(refund.amount)}</strong> untuk menyelesaikan refund dan
                    menerbitkan nomor nota pembatalan (<code className="text-xs">RFD/...</code>).
                  </p>
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <label htmlFor={`ref-${refund.id}`} className="sr-only">
                      Nomor referensi transfer manual
                    </label>
                    <input
                      id={`ref-${refund.id}`}
                      type="text"
                      value={referenceNumbers[refund.id] ?? ''}
                      onChange={(e) =>
                        setReferenceNumbers((prev) => ({ ...prev, [refund.id]: e.target.value }))
                      }
                      placeholder="Contoh: TRF-BCA-20261210-0091"
                      className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleProcessSubmit(refund.id)}
                    >
                      {isBusy ? 'Menerbitkan Nota RFD...' : 'Selesaikan & Terbitkan RFD'}
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
        </div>
      </TabPanelTransition>
    </div>
  );
}
