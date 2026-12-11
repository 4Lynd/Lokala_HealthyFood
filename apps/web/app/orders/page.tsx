'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatDeliveryFee,
  formatJakartaDate,
  formatJakartaDateTime,
  formatOrderStatus,
  formatRupiah,
} from '@/lib/format';
import { useAuth } from '../providers';

function statusBadgeClass(status: string): string {
  if (status === 'PAID') return 'bg-emerald-100 text-emerald-800';
  if (status === 'PENDING_PAYMENT') return 'bg-amber-100 text-amber-800';
  if (status === 'EXPIRED' || status === 'CANCELLED') return 'bg-red-100 text-red-800';
  return 'bg-slate-100 text-slate-700';
}

export default function OrdersListPage() {
  const { user, isBootstrapping } = useAuth();
  const queryClient = useQueryClient();
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['my-orders'],
    enabled: !isBootstrapping && user?.role === 'USER',
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/orders');
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal memuat riwayat pesanan');
        throw new Error(parsed.message);
      }
      return res.data;
    },
  });

  const cancelOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const res = await apiClient.POST('/api/v1/orders/{id}/cancel', {
        params: { path: { id: orderId } },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal membatalkan pesanan');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    onSuccess: async (updatedOrder) => {
      setCancelError(null);
      setConfirmingOrderId(null);
      await queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['order-detail', updatedOrder.id] });
    },
    onError: (err) => {
      setCancelError(err instanceof Error ? err.message : 'Gagal membatalkan pesanan');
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
        untuk melihat riwayat pesanan Anda.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Riwayat pesanan pelanggan hanya tersedia untuk akun USER.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan Saya"
        description="Pantau status pembayaran, unduh nota, atau kelola jadwal makan per sesi."
        actions={
          <Link
            href="/packages"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Pesan Paket Baru
          </Link>
        }
      />

      {ordersQuery.isLoading && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Memuat riwayat pesanan...
        </div>
      )}

      {ordersQuery.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {ordersQuery.error instanceof Error
            ? ordersQuery.error.message
            : 'Gagal memuat riwayat pesanan'}
        </div>
      )}

      {cancelError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {cancelError}
        </div>
      )}

      {ordersQuery.data && ordersQuery.data.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          <p>Anda belum memiliki pesanan.</p>
          <Link
            href="/packages"
            className="mt-3 inline-block font-medium text-emerald-700 underline"
          >
            Lihat paket mingguan yang tersedia
          </Link>
        </div>
      )}

      {ordersQuery.data && ordersQuery.data.length > 0 && (
        <div className="space-y-3">
          {ordersQuery.data.map((order) => (
            <article
              key={order.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">#{order.id}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(order.status)}`}
                    >
                      {formatOrderStatus(order.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    Periode {formatJakartaDate(order.weekStart)} –{' '}
                    {formatJakartaDate(order.weekEnd)} (WIB)
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Dibuat: {formatJakartaDateTime(order.createdAt)} WIB ·{' '}
                    {order.orderDays.length} sesi dipilih
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-500">
                    Ongkir total: {formatDeliveryFee(order.deliveryFee)}
                  </p>
                  <p className="mt-0.5 text-base font-bold text-slate-900">
                    Total: {formatRupiah(order.totalAmount)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                    {order.status === 'PENDING_PAYMENT' && (
                      confirmingOrderId === order.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={cancelOrderMutation.isPending}
                            onClick={() => cancelOrderMutation.mutate(order.id)}
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {cancelOrderMutation.isPending ? 'Membatalkan...' : 'Ya, Batalkan'}
                          </button>
                          <button
                            type="button"
                            disabled={cancelOrderMutation.isPending}
                            onClick={() => setConfirmingOrderId(null)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelError(null);
                            setConfirmingOrderId(order.id);
                          }}
                          className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Batalkan Pesanan
                        </button>
                      )
                    )}
                    <Link
                      href={`/orders/${order.id}`}
                      className="inline-block rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      {order.status === 'PENDING_PAYMENT' ? 'Lanjut Bayar' : 'Lihat Detail'}
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
