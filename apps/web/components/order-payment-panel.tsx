'use client';

import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { PayRequestSchema, type PayRequestInput, type PayResponse } from '@lokala/shared';
import { Select } from '@/components/ui/select';
import { apiClient, type paths } from '@/lib/api-client';
import {
  extractApiError,
  formatJakartaDateTime,
  formatOrderStatus,
  formatRupiah,
} from '@/lib/format';

type OrderDetail =
  paths['/api/v1/orders/{id}']['get']['responses']['200']['content']['application/json'];

const PayFormSchema = PayRequestSchema.refine(
  (val) => val.method !== 'VA' || Boolean(val.bank && val.bank.trim().length > 0),
  {
    message: 'Pilih bank untuk Virtual Account',
    path: ['bank'],
  },
);

const VA_BANKS = [
  { value: 'bca', label: 'BCA Virtual Account' },
  { value: 'bni', label: 'BNI Virtual Account' },
  { value: 'bri', label: 'BRI Virtual Account' },
  { value: 'mandiri', label: 'Mandiri Virtual Account' },
];

function formatCountdown(expiredAtIso: string | null, nowMs: number): string | null {
  if (!expiredAtIso) return null;
  const targetMs = new Date(expiredAtIso).getTime();
  if (Number.isNaN(targetMs)) return null;
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec === 0) {
    return '00:00:00 (menunggu pembaruan status dari server)';
  }
  const hours = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const seconds = String(diffSec % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function OrderPaymentPanel({
  order,
  onOrderUpdated,
  isPolling,
}: {
  order: OrderDetail;
  onOrderUpdated: () => void;
  isPolling: boolean;
}) {
  const [createdPayInfo, setCreatedPayInfo] = useState<PayResponse | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [invoiceMeta, setInvoiceMeta] = useState<{
    invoiceNo: string;
    issuedAt: string;
  } | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  const activeExpiredAt = createdPayInfo?.expiredAt ?? order.payment?.expiredAt ?? null;

  useEffect(() => {
    if (order.status !== 'PENDING_PAYMENT' || !activeExpiredAt) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [order.status, activeExpiredAt]);

  const {
    register,
    control,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<PayRequestInput>({
    resolver: zodResolver(PayFormSchema),
    defaultValues: {
      method: 'QRIS',
      bank: 'bca',
    },
  });

  const selectedMethod = watch('method');

  const createPayMutation = useMutation({
    mutationFn: async (values: PayRequestInput) => {
      const payload: PayRequestInput = {
        method: values.method,
        bank: values.method === 'VA' ? values.bank ?? null : null,
      };
      const res = await apiClient.POST('/api/v1/orders/{id}/pay', {
        params: { path: { id: order.id } },
        body: payload,
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal membuat instruksi pembayaran');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    onSuccess: (data) => {
      setPayError(null);
      setCreatedPayInfo(data);
      onOrderUpdated();
    },
    onError: (err) => {
      setPayError(
        err instanceof Error ? err.message : 'Gagal membuat instruksi pembayaran',
      );
    },
  });

  const downloadInvoiceMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.GET('/api/v1/orders/{id}/invoice', {
        params: { path: { id: order.id } },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Nota belum tersedia');
        throw new Error(parsed.message);
      }
      return res.data;
    },
    onSuccess: (inv) => {
      setInvoiceError(null);
      setInvoiceMeta({ invoiceNo: inv.invoiceNo, issuedAt: inv.issuedAt });
      window.open(inv.signedUrl, '_blank', 'noopener,noreferrer');
    },
    onError: (err) => {
      setInvoiceError(err instanceof Error ? err.message : 'Gagal mengunduh nota');
    },
  });

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(label);
      setTimeout(() => setCopiedText(null), 2000);
    } catch {
      setCopiedText(null);
    }
  };

  if (order.status === 'PAID') {
    return (
      <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-emerald-950">Pembayaran Lunas</h2>
            <p className="mt-0.5 text-sm text-emerald-900">
              Total dibayar: <strong>{formatRupiah(order.totalAmount)}</strong>
              {order.payment?.method ? ` · Metode ${order.payment.method}` : ''}
            </p>
            {order.payment?.paidAt && (
              <p className="mt-0.5 text-xs text-emerald-800">
                Waktu bayar: {formatJakartaDateTime(order.payment.paidAt)} WIB
              </p>
            )}
            {invoiceMeta && (
              <p className="mt-1 text-xs font-medium text-emerald-900">
                Nomor Nota: {invoiceMeta.invoiceNo} (terbit{' '}
                {formatJakartaDateTime(invoiceMeta.issuedAt)} WIB)
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => downloadInvoiceMutation.mutate()}
            disabled={downloadInvoiceMutation.isPending}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {downloadInvoiceMutation.isPending
              ? 'Menyiapkan Nota...'
              : 'Unduh Nota Pembayaran (PDF)'}
          </button>
        </div>

        {invoiceError && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700">
            {invoiceError}
          </p>
        )}
      </section>
    );
  }

  if (order.status !== 'PENDING_PAYMENT') {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Status Pesanan: {formatOrderStatus(order.status)}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Pesanan ini sudah tidak dalam status menunggu pembayaran.
        </p>
      </section>
    );
  }

  // PENDING_PAYMENT dan belum pernah membuat instruksi pembayaran
  if (!order.payment && !createdPayInfo) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Pilih Metode Pembayaran</h2>
        <p className="mt-1 text-xs text-slate-600">
          Tagihan server: <strong>{formatRupiah(order.totalAmount)}</strong>. Status lunas hanya
          diperbarui otomatis oleh server setelah pembayaran terkonfirmasi oleh gateway.
        </p>

        {payError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {payError}
          </div>
        )}

        <form
          onSubmit={handleSubmit((values) => createPayMutation.mutate(values))}
          className="mt-4 space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${
                selectedMethod === 'QRIS'
                  ? 'border-emerald-600 bg-emerald-50/50 font-medium'
                  : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                value="QRIS"
                {...register('method')}
                className="text-emerald-600 focus:ring-emerald-600"
              />
              <span>QRIS (Semua e-wallet &amp; m-banking)</span>
            </label>

            <label
              className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${
                selectedMethod === 'VA'
                  ? 'border-emerald-600 bg-emerald-50/50 font-medium'
                  : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                value="VA"
                {...register('method')}
                className="text-emerald-600 focus:ring-emerald-600"
              />
              <span>Virtual Account Bank</span>
            </label>
          </div>

          {selectedMethod === 'VA' && (
            <div>
              <label htmlFor="va-bank" className="block text-xs font-medium text-foreground">
                Pilih Bank Virtual Account
              </label>
              <Controller
                control={control}
                name="bank"
                render={({ field }) => (
                  <Select
                    id="va-bank"
                    value={field.value ?? 'bca'}
                    onChange={field.onChange}
                    options={VA_BANKS}
                    className="mt-1.5 sm:max-w-xs"
                  />
                )}
              />
              {errors.bank && (
                <p className="mt-1 text-xs text-red-600">{errors.bank.message}</p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={createPayMutation.isPending}
            className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {createPayMutation.isPending ? 'Membuat Tagihan...' : 'Buat Pembayaran'}
          </button>
        </form>
      </section>
    );
  }

  // PENDING_PAYMENT dengan instruksi pembayaran aktif
  const activeMethod = createdPayInfo?.method ?? order.payment?.method ?? 'QRIS';
  const activeAmount = createdPayInfo?.amount ?? order.payment?.amount ?? order.totalAmount;
  const activeRef = createdPayInfo?.providerRef ?? order.payment?.providerRef ?? '-';
  const qrString = createdPayInfo?.qrString ?? null;
  const vaNumber = createdPayInfo?.vaNumber ?? null;
  const countdownText = formatCountdown(activeExpiredAt, nowMs);

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Menunggu Pembayaran ({activeMethod})
          </h2>
          <p className="mt-0.5 text-sm text-slate-700">
            Nominal tagihan server: <strong>{formatRupiah(activeAmount)}</strong>
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-500">Referensi: {activeRef}</p>
        </div>

        <div className="text-right">
          {countdownText && (
            <div className="rounded-lg bg-white px-3 py-1.5 text-xs shadow-sm border border-amber-200">
              <span className="text-slate-500">Sisa waktu bayar: </span>
              <strong className="font-mono text-sm text-amber-800">{countdownText}</strong>
            </div>
          )}
          {activeExpiredAt && (
            <p className="mt-1 text-xs text-slate-500">
              Batas: {formatJakartaDateTime(activeExpiredAt)} WIB
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        {activeMethod === 'QRIS' && qrString ? (
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              {/* Dirender lokal di browser tanpa mengirim qrString ke pihak ketiga */}
              <QRCodeSVG value={qrString} size={176} level="M" />
            </div>
            <div className="flex-1 space-y-2 text-xs text-slate-600">
              <p className="text-sm font-medium text-slate-900">
                Pindai kode QRIS di samping menggunakan aplikasi pembayaran Anda.
              </p>
              <p className="break-all rounded bg-slate-50 p-2 font-mono text-slate-700">
                {qrString}
              </p>
              <button
                type="button"
                onClick={() => void handleCopy('QRIS', qrString)}
                className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedText === 'QRIS' ? 'Tersalin' : 'Salin Payload QRIS'}
              </button>
            </div>
          </div>
        ) : activeMethod === 'VA' && vaNumber ? (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Nomor Virtual Account
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xl font-bold tracking-wider text-slate-900">
                {vaNumber}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('VA', vaNumber)}
                className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedText === 'VA' ? 'Tersalin' : 'Salin Nomor VA'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-600">
            Tagihan {activeMethod} sudah dibuat dengan referensi{' '}
            <span className="font-mono font-medium">{activeRef}</span>. Kode QR / nomor VA hanya
            ditampilkan saat pembuatan tagihan; halaman ini tetap memantau status pembayaran Anda
            secara otomatis dari server.
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {isPolling
            ? 'Memeriksa status pembayaran ke server...'
            : 'Status pembayaran dipantau otomatis setiap 3 detik dari server.'}
        </span>
        <button
          type="button"
          onClick={onOrderUpdated}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          Periksa Status Sekarang
        </button>
      </div>
    </section>
  );
}
