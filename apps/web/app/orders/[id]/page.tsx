'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CancelDayRequestSchema,
  OrderNoteSchema,
  type CancelDayRequestInput,
  type OrderNoteInput,
  type RefundResponse,
} from '@lokala/shared';
import { OrderPaymentPanel } from '@/components/order-payment-panel';
import { apiClient, type paths } from '@/lib/api-client';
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
import { useAuth } from '../../providers';

type OrderDetail =
  paths['/api/v1/orders/{id}']['get']['responses']['200']['content']['application/json'];
type OrderDayItem = OrderDetail['orderDays'][number];

function OrderDayRow({
  orderId,
  orderStatus,
  day,
  onChanged,
}: {
  orderId: string;
  orderStatus: OrderDetail['status'];
  day: OrderDayItem;
  onChanged: () => void;
}) {
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [submittedRefund, setSubmittedRefund] = useState<RefundResponse | null>(null);

  const noteForm = useForm<OrderNoteInput>({
    resolver: zodResolver(OrderNoteSchema),
    values: { note: day.note ?? '' },
  });

  const cancelForm = useForm<CancelDayRequestInput>({
    resolver: zodResolver(CancelDayRequestSchema),
    defaultValues: { reason: '' },
  });

  const saveNoteMutation = useMutation({
    mutationFn: async (values: OrderNoteInput) => {
      const res = await apiClient.PUT('/api/v1/orders/{id}/days/{dayId}/note', {
        params: { path: { id: orderId, dayId: day.id } },
        body: { note: values.note?.trim() || null },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal menyimpan catatan');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    onSuccess: () => {
      setNoteError(null);
      setIsEditingNote(false);
      onChanged();
    },
    onError: (err) => {
      setNoteError(err instanceof Error ? err.message : 'Gagal menyimpan catatan');
    },
  });

  const cancelDayMutation = useMutation({
    mutationFn: async (values: CancelDayRequestInput) => {
      const res = await apiClient.POST('/api/v1/orders/{id}/days/{dayId}/cancel', {
        params: { path: { id: orderId, dayId: day.id } },
        body: { reason: values.reason?.trim() || null },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal mengajukan pembatalan sesi');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    onSuccess: (refund) => {
      setCancelError(null);
      setIsCancelling(false);
      setSubmittedRefund(refund);
      onChanged();
    },
    onError: (err) => {
      setCancelError(
        err instanceof Error ? err.message : 'Gagal mengajukan pembatalan sesi',
      );
    },
  });

  const canEditNote =
    day.status === 'SCHEDULED' &&
    orderStatus !== 'EXPIRED' &&
    orderStatus !== 'CANCELLED';

  const canRequestCancel = orderStatus === 'PAID' && day.status === 'SCHEDULED';

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">
              {formatDayOfWeek(day.dayOfWeek)}
            </span>
            <span className="rounded bg-white px-2 py-0.5 text-xs font-medium text-slate-700 border border-slate-200">
              {formatMealSlot(day.mealSlot)}
            </span>
            <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-medium text-slate-800">
              {formatOrderDayStatus(day.status)}
            </span>
          </div>

          <p className="mt-1 text-xs text-slate-600">
            Jumlah: <strong>{day.quantity} box</strong> · Harga server per box:{' '}
            <strong>{formatRupiah(day.dayPrice)}</strong> · Ongkir sesi:{' '}
            <strong>{formatDeliveryFee(day.deliveryFee)}</strong>
          </p>

          {/* Catatan pengguna dirender aman sebagai teks biasa React */}
          <div className="mt-2 text-xs text-slate-700">
            <span>Catatan: </span>
            {day.note ? (
              <span className="font-medium text-slate-900">{day.note}</span>
            ) : (
              <span className="italic text-slate-400">Tidak ada catatan</span>
            )}
            {canEditNote && !isEditingNote && (
              <button
                type="button"
                onClick={() => {
                  setNoteError(null);
                  setIsEditingNote(true);
                }}
                className="ml-2 font-medium text-emerald-700 hover:underline"
              >
                Ubah catatan
              </button>
            )}
          </div>
        </div>

        {canRequestCancel && !isCancelling && (
          <button
            type="button"
            onClick={() => {
              setCancelError(null);
              setIsCancelling(true);
            }}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            Ajukan Pembatalan Sesi
          </button>
        )}
      </div>

      {submittedRefund && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          Pengajuan pembatalan tercatat di server (status: <strong>{submittedRefund.status}</strong>
          , nilai refund server: <strong>{formatRupiah(submittedRefund.amount)}</strong>). Menunggu
          persetujuan admin.
        </div>
      )}

      {isEditingNote && (
        <form
          onSubmit={noteForm.handleSubmit((values) => saveNoteMutation.mutate(values))}
          className="mt-3 space-y-2 border-t border-slate-200 pt-3"
          noValidate
        >
          <label
            htmlFor={`edit-note-${day.id}`}
            className="block text-xs font-medium text-slate-700"
          >
            Catatan Makan (maks 200 karakter, teks biasa)
          </label>
          <input
            id={`edit-note-${day.id}`}
            type="text"
            maxLength={200}
            {...noteForm.register('note')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {noteForm.formState.errors.note && (
            <p className="text-xs text-red-600">{noteForm.formState.errors.note.message}</p>
          )}
          {noteError && (
            <p role="alert" className="text-xs text-red-600">
              {noteError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saveNoteMutation.isPending}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saveNoteMutation.isPending ? 'Menyimpan...' : 'Simpan Catatan'}
            </button>
            <button
              type="button"
              onClick={() => setIsEditingNote(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {isCancelling && (
        <form
          onSubmit={cancelForm.handleSubmit((values) => cancelDayMutation.mutate(values))}
          className="mt-3 space-y-2 border-t border-red-200 pt-3"
          noValidate
        >
          <label
            htmlFor={`cancel-reason-${day.id}`}
            className="block text-xs font-medium text-slate-700"
          >
            Alasan Pembatalan Sesi (opsional, maks 500 karakter)
          </label>
          <textarea
            id={`cancel-reason-${day.id}`}
            rows={2}
            maxLength={500}
            placeholder="Contoh: Berhalangan hadir di rumah pada sesi ini"
            {...cancelForm.register('reason')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-red-600 focus:outline-none"
          />
          {cancelForm.formState.errors.reason && (
            <p className="text-xs text-red-600">
              {cancelForm.formState.errors.reason.message}
            </p>
          )}
          {cancelError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {cancelError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={cancelDayMutation.isPending}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {cancelDayMutation.isPending ? 'Mengirim Pengajuan...' : 'Konfirmasi Pengajuan Refund'}
            </button>
            <button
              type="button"
              onClick={() => setIsCancelling(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = typeof params?.id === 'string' ? params.id : '';
  const { user, isBootstrapping } = useAuth();
  const queryClient = useQueryClient();

  const orderQuery = useQuery({
    queryKey: ['order-detail', orderId],
    enabled: !isBootstrapping && user?.role === 'USER' && orderId.length > 0,
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/orders/{id}', {
        params: { path: { id: orderId } },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Pesanan tidak ditemukan');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    // Polling otomatis setiap 3 detik selama status pesanan dari server masih PENDING_PAYMENT.
    refetchInterval: (query) =>
      query.state.data?.status === 'PENDING_PAYMENT' ? 3000 : false,
  });

  const refreshOrder = () => {
    void queryClient.invalidateQueries({ queryKey: ['order-detail', orderId] });
    void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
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
        untuk melihat detail pesanan.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Detail pesanan pelanggan hanya tersedia untuk akun USER.
      </div>
    );
  }

  if (orderQuery.isLoading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Memuat detail pesanan...
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
      >
        <p>
          {orderQuery.error instanceof Error
            ? orderQuery.error.message
            : 'Pesanan tidak ditemukan'}
        </p>
        <Link
          href="/orders"
          className="mt-3 inline-block font-medium text-red-800 underline"
        >
          Kembali ke Pesanan Saya
        </Link>
      </div>
    );
  }

  const order = orderQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/orders" className="text-xs font-medium text-emerald-700 hover:underline">
            &larr; Kembali ke Pesanan Saya
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            Detail Pesanan <span className="font-mono text-base font-normal">#{order.id}</span>
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Dibuat: {formatJakartaDateTime(order.createdAt)} WIB · Periode{' '}
            {formatJakartaDate(order.weekStart)} – {formatJakartaDate(order.weekEnd)} (WIB)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-right shadow-sm">
          <p className="text-xs text-slate-500">
            Status: <strong className="text-slate-900">{formatOrderStatus(order.status)}</strong>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Ongkir total server: <strong>{formatDeliveryFee(order.deliveryFee)}</strong>
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            Total Tagihan: {formatRupiah(order.totalAmount)}
          </p>
        </div>
      </div>

      <OrderPaymentPanel
        order={order}
        onOrderUpdated={refreshOrder}
        isPolling={orderQuery.isFetching}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Rincian Sesi Makanan ({order.orderDays.length} sesi)
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Seluruh harga per box dan ongkir per sesi di bawah berasal langsung dari perhitungan
          server. Pembatalan per sesi dapat diajukan setelah pesanan lunas dan sebelum batas waktu
          pembatalan sesi tersebut.
        </p>

        <div className="mt-4 space-y-3">
          {order.orderDays.map((day) => (
            <OrderDayRow
              key={day.id}
              orderId={order.id}
              orderStatus={order.status}
              day={day}
              onChanged={refreshOrder}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
