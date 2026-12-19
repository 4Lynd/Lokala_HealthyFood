'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PayRequestSchema,
  type PayRequestInput,
  type PayResponse,
  type PaymentInstructionResponse,
  type PaymentProofUploadResponse,
} from '@lokala/shared';
import { apiClient, uploadAuthorizedFormData, type paths } from '@/lib/api-client';
import {
  extractApiError,
  formatJakartaDateTime,
  formatOrderStatus,
  formatRupiah,
} from '@/lib/format';

type OrderDetail =
  paths['/api/v1/orders/{id}']['get']['responses']['200']['content']['application/json'];

interface BankAccountOption {
  bankName: string;
  accountNumber: string;
  accountHolderName: string;
}

const MANUAL_BANK_ACCOUNTS: readonly BankAccountOption[] = [
  {
    bankName: 'BCA',
    accountNumber: '7850861531',
    accountHolderName: 'INTAN AYU SAFITRI',
  },
  {
    bankName: 'BSI',
    accountNumber: '7336545107',
    accountHolderName: 'INTAN AYU SAFITRI',
  },
];

// Fitur QRIS dan VA disembunyikan sementara sesuai permintaan (pembayaran hanya lewat transfer bank).
// const VA_BANKS = [
//   { value: 'bca', label: 'BCA Virtual Account' },
//   { value: 'bni', label: 'BNI Virtual Account' },
//   { value: 'bri', label: 'BRI Virtual Account' },
//   { value: 'mandiri', label: 'Mandiri Virtual Account' },
// ];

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

function NoRefundNotice() {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
      <strong>Tidak bisa refund/cancel setelah transaksi</strong>
    </div>
  );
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
  const queryClient = useQueryClient();
  const [createdPayInfo, setCreatedPayInfo] = useState<PayResponse | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedProofFile, setSelectedProofFile] = useState<File | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [proofSuccess, setProofSuccess] = useState<string | null>(null);
  const [invoiceMeta, setInvoiceMeta] = useState<{
    invoiceNo: string;
    issuedAt: string;
  } | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  const hasExistingPayment = Boolean(order.payment || createdPayInfo);

  const paymentInstructionQuery = useQuery({
    queryKey: ['order-payment-instruction', order.id],
    enabled: order.status === 'PENDING_PAYMENT' && hasExistingPayment,
    queryFn: async (): Promise<PaymentInstructionResponse | null> => {
      const res = await apiClient.GET('/api/v1/orders/{id}/payment', {
        params: { path: { id: order.id } },
      });
      if (!res.data) {
        return null;
      }
      return res.data;
    },
    refetchInterval: order.status === 'PENDING_PAYMENT' ? 5000 : false,
  });

  const instruction = paymentInstructionQuery.data ?? null;
  const activeExpiredAt =
    instruction?.expiredAt ?? createdPayInfo?.expiredAt ?? order.payment?.expiredAt ?? null;

  useEffect(() => {
    if (order.status !== 'PENDING_PAYMENT' || !activeExpiredAt) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [order.status, activeExpiredAt]);

  const { register, handleSubmit } = useForm<PayRequestInput>({
    resolver: zodResolver(PayRequestSchema),
    defaultValues: {
      method: 'BANK_TRANSFER',
      bank: null,
    },
  });

  const createPayMutation = useMutation({
    mutationFn: async (values: PayRequestInput) => {
      const payload: PayRequestInput = {
        method: values.method || 'BANK_TRANSFER',
        bank: null,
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
      void queryClient.invalidateQueries({ queryKey: ['order-payment-instruction', order.id] });
      onOrderUpdated();
    },
    onError: (err) => {
      setPayError(
        err instanceof Error ? err.message : 'Gagal membuat instruksi pembayaran',
      );
    },
  });

  const uploadProofMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('proof', file);
      return uploadAuthorizedFormData<PaymentProofUploadResponse>(
        `/api/v1/orders/${order.id}/payment/proof`,
        fd,
      );
    },
    onSuccess: () => {
      setProofError(null);
      setProofSuccess('Bukti transfer berhasil diunggah dan sedang menunggu verifikasi admin.');
      setSelectedProofFile(null);
      void queryClient.invalidateQueries({ queryKey: ['order-payment-instruction', order.id] });
      onOrderUpdated();
    },
    onError: (err) => {
      setProofSuccess(null);
      setProofError(err instanceof Error ? err.message : 'Gagal mengunggah bukti pembayaran');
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
        <h2 className="text-base font-semibold text-slate-900">Pembayaran Transfer Bank</h2>
        <p className="mt-1 text-xs text-slate-600">
          Tagihan server: <strong>{formatRupiah(order.totalAmount)}</strong>. Pembayaran saat ini
          hanya melalui transfer bank ke rekening resmi di bawah ini.
        </p>

        <div className="mt-3">
          <NoRefundNotice />
        </div>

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
          <div className="grid grid-cols-1 gap-3">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-emerald-600 bg-emerald-50/50 p-3 text-sm font-medium">
              <input
                type="radio"
                value="BANK_TRANSFER"
                checked
                readOnly
                {...register('method')}
                className="text-emerald-600 focus:ring-emerald-600"
              />
              <span>Transfer Bank (BCA / BSI)</span>
            </label>

            {/* Fitur QRIS dan VA disembunyikan sementara sesuai permintaan (hanya transfer bank) */}
            {/*
            <label>QRIS (Semua e-wallet & m-banking)</label>
            <label>Virtual Account Bank</label>
            */}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {MANUAL_BANK_ACCOUNTS.map((account) => (
              <div
                key={`${account.bankName}-${account.accountNumber}`}
                className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs"
              >
                <p className="font-semibold text-slate-900">{account.bankName}</p>
                <p className="mt-0.5 text-slate-700">An. {account.accountHolderName}</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                  {account.accountNumber}
                </p>
              </div>
            ))}
          </div>

          <div className="flex justify-center pt-1">
            <button
              type="submit"
              disabled={createPayMutation.isPending}
              className="inline-flex w-full items-center justify-center rounded-lg bg-emerald-600 px-5 py-2.5 text-center text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 sm:w-auto sm:min-w-[240px]"
            >
              {createPayMutation.isPending ? 'Membuat Tagihan...' : 'Lanjut ke Instruksi Transfer'}
            </button>
          </div>
        </form>
      </section>
    );
  }

  // PENDING_PAYMENT dengan instruksi pembayaran aktif
  const activeMethod = instruction?.method ?? createdPayInfo?.method ?? order.payment?.method ?? 'BANK_TRANSFER';
  const activeAmount = instruction?.amount ?? createdPayInfo?.amount ?? order.payment?.amount ?? order.totalAmount;
  const activeUniqueCode = instruction?.uniqueCode ?? createdPayInfo?.uniqueCode ?? null;
  const activePayableAmount =
    instruction?.payableAmount ??
    createdPayInfo?.payableAmount ??
    activeAmount + (activeUniqueCode ?? 0);
  const activeStatus = instruction?.status ?? createdPayInfo?.status ?? order.payment?.status ?? 'PENDING';
  const activeRef = instruction?.providerRef ?? createdPayInfo?.providerRef ?? order.payment?.providerRef ?? '-';
  const countdownText = formatCountdown(activeExpiredAt, nowMs);
  const backendBank = instruction?.bankTransfer ?? createdPayInfo?.bankTransfer ?? null;

  const displayedAccounts: BankAccountOption[] = [...MANUAL_BANK_ACCOUNTS];
  if (
    backendBank &&
    !displayedAccounts.some(
      (acc) =>
        acc.bankName.toUpperCase() === backendBank.bankName.toUpperCase() &&
        acc.accountNumber === backendBank.accountNumber,
    )
  ) {
    displayedAccounts.push(backendBank);
  }

  const isAwaitingVerification = activeStatus === 'AWAITING_VERIFICATION';

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {isAwaitingVerification
              ? 'Bukti Transfer Sedang Diverifikasi'
              : `Menunggu Pembayaran (${activeMethod === 'BANK_TRANSFER' ? 'Transfer Bank' : activeMethod})`}
          </h2>
          <p className="mt-0.5 text-sm text-slate-700">
            Total tagihan: <strong>{formatRupiah(activeAmount)}</strong>
            {activeUniqueCode !== null && (
              <>
                {' '}
                + kode unik <strong>{activeUniqueCode}</strong>
              </>
            )}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-500">Referensi: {activeRef}</p>
        </div>

        <div className="text-right">
          {countdownText && !isAwaitingVerification && (
            <div className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs shadow-sm">
              <span className="text-slate-500">Sisa waktu bayar: </span>
              <strong className="font-mono text-sm text-amber-800">{countdownText}</strong>
            </div>
          )}
          {activeExpiredAt && !isAwaitingVerification && (
            <p className="mt-1 text-xs text-slate-500">
              Batas: {formatJakartaDateTime(activeExpiredAt)} WIB
            </p>
          )}
        </div>
      </div>

      <div className="mt-3">
        <NoRefundNotice />
      </div>

      <div className="mt-4 space-y-4 rounded-lg border border-slate-200 bg-white p-4">
        {/* Nominal yang harus ditransfer */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
          <div>
            <p className="text-xs font-medium text-emerald-900">
              Nominal yang harus ditransfer (tepat hingga digit terakhir):
            </p>
            <p className="mt-0.5 font-mono text-lg font-bold text-emerald-950 sm:text-xl">
              {formatRupiah(activePayableAmount)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy('AMOUNT', String(activePayableAmount))}
            className="rounded border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
          >
            {copiedText === 'AMOUNT' ? 'Nominal Tersalin' : 'Salin Nominal'}
          </button>
        </div>

        {/* Daftar rekening tujuan transfer */}
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Rekening Tujuan Transfer
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {displayedAccounts.map((account) => {
              const copyKey = `REK-${account.bankName}-${account.accountNumber}`;
              return (
                <div
                  key={copyKey}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{account.bankName}</p>
                    <p className="text-xs text-slate-700">An. {account.accountHolderName}</p>
                    <p className="mt-1 font-mono text-base font-bold tracking-wide text-slate-900">
                      {account.accountNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(copyKey, account.accountNumber)}
                    className="shrink-0 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedText === copyKey ? 'Tersalin' : 'Salin No. Rek'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Fitur QRIS disembunyikan sementara sesuai permintaan */}

        {/* Status verifikasi atau form unggah bukti transfer */}
        {isAwaitingVerification ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <p className="font-semibold">Bukti transfer telah diterima (Diproses)</p>
            <p className="mt-1">
              Admin sedang memeriksa mutasi rekening. Status pesanan akan otomatis berubah menjadi{' '}
              <strong>Lunas</strong> setelah dikonfirmasi.
            </p>
          </div>
        ) : (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {instruction?.rejectionReason && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <p className="font-semibold">Bukti transfer sebelumnya ditolak:</p>
                <p className="mt-0.5">{instruction.rejectionReason}</p>
                <p className="mt-1 text-red-700">Silakan unggah ulang bukti transfer yang benar.</p>
              </div>
            )}

            <div>
              <label
                htmlFor={`payment-proof-${order.id}`}
                className="block text-xs font-semibold text-slate-800"
              >
                Unggah Bukti Transfer (JPEG / PNG / WebP, maks 5 MB)
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <input
                  id={`payment-proof-${order.id}`}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    setProofError(null);
                    setProofSuccess(null);
                    setSelectedProofFile(e.target.files?.[0] ?? null);
                  }}
                  className="block text-xs text-slate-700 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                />
                <button
                  type="button"
                  disabled={!selectedProofFile || uploadProofMutation.isPending}
                  onClick={() => {
                    if (!selectedProofFile) {
                      setProofError('Pilih file gambar bukti transfer terlebih dahulu.');
                      return;
                    }
                    uploadProofMutation.mutate(selectedProofFile);
                  }}
                  className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {uploadProofMutation.isPending ? 'Mengunggah...' : 'Kirim Bukti Transfer'}
                </button>
              </div>
              {proofError && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                  {proofError}
                </p>
              )}
              {proofSuccess && (
                <p className="mt-2 text-xs font-medium text-emerald-700">{proofSuccess}</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {isPolling
            ? 'Memeriksa status pembayaran ke server...'
            : 'Status pembayaran dipantau otomatis dari server.'}
        </span>
        <button
          type="button"
          onClick={() => {
            void paymentInstructionQuery.refetch();
            onOrderUpdated();
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          Periksa Status Sekarang
        </button>
      </div>
    </section>
  );
}
