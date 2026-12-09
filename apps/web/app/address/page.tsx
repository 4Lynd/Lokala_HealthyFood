'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AddressInputSchema,
  type AddressInput,
  type AddressResponse,
} from '@lokala/shared';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '../providers';

type AddressQueryResult =
  | { status: 'found'; address: AddressResponse }
  | { status: 'missing' };

function extractErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'error' in err) {
    const inner = (err as { error?: { message?: unknown } }).error;
    if (inner && typeof inner.message === 'string') {
      return inner.message;
    }
  }
  return fallback;
}

export default function AddressPage() {
  const { user, isBootstrapping } = useAuth();
  const queryClient = useQueryClient();
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const addressQuery = useQuery<AddressQueryResult>({
    queryKey: ['me-address'],
    enabled: !isBootstrapping && user?.role === 'USER',
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/me/address');
      if (res.data) {
        return { status: 'found', address: res.data };
      }
      if (res.response.status === 404) {
        return { status: 'missing' };
      }
      throw new Error(extractErrorMessage(res.error, 'Gagal memuat alamat'));
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AddressInput>({
    resolver: zodResolver(AddressInputSchema),
    defaultValues: {
      label: '',
      street: '',
      city: '',
      postalCode: '',
    },
  });

  useEffect(() => {
    if (addressQuery.data?.status === 'found') {
      const addr = addressQuery.data.address;
      reset({
        label: addr.label,
        street: addr.street,
        city: addr.city,
        postalCode: addr.postalCode,
      });
    }
  }, [addressQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: async (input: AddressInput) => {
      const res = await apiClient.PUT('/api/v1/me/address', { body: input });
      if (!res.data) {
        throw new Error(extractErrorMessage(res.error, 'Gagal menyimpan alamat'));
      }
      return res.data;
    },
    onSuccess: (saved) => {
      setSaveError(null);
      setSavedBanner('Alamat berhasil disimpan dan koordinat diperbarui.');
      queryClient.setQueryData<AddressQueryResult>(['me-address'], {
        status: 'found',
        address: saved,
      });
    },
    onError: (err) => {
      setSavedBanner(null);
      setSaveError(err instanceof Error ? err.message : 'Gagal menyimpan alamat');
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
        untuk mengatur alamat pengantaran.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Halaman alamat hanya tersedia untuk akun pelanggan (USER).
      </div>
    );
  }

  const savedAddress =
    addressQuery.data?.status === 'found' ? addressQuery.data.address : null;
  const mapUrl = savedAddress
    ? `https://www.openstreetmap.org/?mlat=${savedAddress.latitude}&mlon=${savedAddress.longitude}#map=17/${savedAddress.latitude}/${savedAddress.longitude}`
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Alamat Pengantaran</h1>
          <p className="mt-1 text-sm text-slate-600">
            Alamat wajib diisi sebelum checkout agar ongkir per sesi dapat dihitung server.
          </p>
        </div>
        <Link
          href="/packages"
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Ke Paket Mingguan
        </Link>
      </div>

      {addressQuery.isLoading && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Memuat alamat tersimpan...
        </div>
      )}

      {addressQuery.isError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {addressQuery.error instanceof Error
            ? addressQuery.error.message
            : 'Gagal memuat alamat'}
        </div>
      )}

      {addressQuery.data?.status === 'missing' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Belum ada alamat tersimpan. Lengkapi alamat di bawah sebelum melakukan checkout.
        </div>
      )}

      {savedAddress && mapUrl && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">Koordinat dari server ({savedAddress.label})</p>
              <p className="mt-0.5 font-mono text-xs text-emerald-800">
                Lat: {savedAddress.latitude.toFixed(6)}, Lng: {savedAddress.longitude.toFixed(6)}
              </p>
            </div>
            <a
              href={mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Lihat di peta
            </a>
          </div>
          <p className="mt-2 text-xs text-emerald-800">
            Jika titik peta belum sesuai, perbaiki rincian alamat lalu simpan ulang.
          </p>
        </div>
      )}

      {savedBanner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {savedBanner}
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {saveError}
        </div>
      )}

      <form
        onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        noValidate
      >
        <div>
          <label htmlFor="label" className="block text-sm font-medium text-slate-700">
            Label Alamat
          </label>
          <input
            id="label"
            type="text"
            placeholder="Rumah / Kantor"
            {...register('label')}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {errors.label && (
            <p className="mt-1 text-xs text-red-600">{errors.label.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="street" className="block text-sm font-medium text-slate-700">
            Jalan dan Nomor
          </label>
          <input
            id="street"
            type="text"
            placeholder="Jl. Slamet Riyadi No. 100"
            {...register('street')}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {errors.street && (
            <p className="mt-1 text-xs text-red-600">{errors.street.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="city" className="block text-sm font-medium text-slate-700">
              Kota
            </label>
            <input
              id="city"
              type="text"
              placeholder="Surakarta"
              {...register('city')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
            {errors.city && (
              <p className="mt-1 text-xs text-red-600">{errors.city.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="postalCode" className="block text-sm font-medium text-slate-700">
              Kode Pos
            </label>
            <input
              id="postalCode"
              type="text"
              placeholder="57111"
              {...register('postalCode')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
            {errors.postalCode && (
              <p className="mt-1 text-xs text-red-600">{errors.postalCode.message}</p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || saveMutation.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Alamat'}
        </button>
      </form>
    </div>
  );
}
