'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AddressInputSchema,
  type AddressInput,
  type AddressResponse,
} from '@lokala/shared';
import {
  buildGoogleMapsExternalUrl,
  GoogleMapPicker,
  SURAKARTA_DEFAULT_COORDS,
  type Coordinates,
} from '@/components/google-map-picker';
import { Button, ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { apiClient } from '@/lib/api-client';
import { extractApiError } from '@/lib/format';
import { useAuth } from '../providers';

type AddressQueryResult =
  | { status: 'found'; address: AddressResponse }
  | { status: 'missing' };

export default function AddressPage() {
  const router = useRouter();
  const { user, isBootstrapping, setAuthenticatedUser } = useAuth();
  const queryClient = useQueryClient();
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pinCoords, setPinCoords] = useState<Coordinates>(SURAKARTA_DEFAULT_COORDS);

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
      throw new Error(extractApiError(res.error, 'Gagal memuat alamat').message);
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AddressInput>({
    resolver: zodResolver(AddressInputSchema),
    defaultValues: {
      label: '',
      street: '',
      city: 'Surakarta',
      postalCode: '',
      note: '',
      latitude: SURAKARTA_DEFAULT_COORDS.latitude,
      longitude: SURAKARTA_DEFAULT_COORDS.longitude,
    },
  });

  const watchedStreet = watch('street') ?? '';
  const watchedCity = watch('city') ?? '';
  const watchedPostalCode = watch('postalCode') ?? '';
  const watchedNote = watch('note') ?? '';
  const combinedSearchAddress = [watchedStreet, watchedCity, watchedPostalCode]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');

  useEffect(() => {
    if (addressQuery.data?.status === 'found') {
      const addr = addressQuery.data.address;
      const loadedCoords: Coordinates = {
        latitude: addr.latitude,
        longitude: addr.longitude,
      };
      setPinCoords(loadedCoords);
      reset({
        label: addr.label,
        street: addr.street,
        city: addr.city,
        postalCode: addr.postalCode,
        note: addr.note ?? '',
        latitude: addr.latitude,
        longitude: addr.longitude,
      });
    }
  }, [addressQuery.data, reset]);

  const handlePinChange = (next: Coordinates) => {
    setPinCoords(next);
    setValue('latitude', next.latitude, { shouldDirty: true, shouldValidate: true });
    setValue('longitude', next.longitude, { shouldDirty: true, shouldValidate: true });
  };

  const saveMutation = useMutation({
    mutationFn: async (input: AddressInput) => {
      const isFirstTimeAddress =
        user?.hasAddress !== true && addressQuery.data?.status !== 'found';
      const payload: AddressInput = {
        ...input,
        note: input.note?.trim() ? input.note.trim() : null,
        latitude: pinCoords.latitude,
        longitude: pinCoords.longitude,
      };
      const res = await apiClient.PUT('/api/v1/me/address', { body: payload });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menyimpan alamat').message);
      }
      return { saved: res.data, isFirstTimeAddress };
    },
    onSuccess: ({ saved, isFirstTimeAddress }) => {
      setSaveError(null);
      setPinCoords({ latitude: saved.latitude, longitude: saved.longitude });
      queryClient.setQueryData<AddressQueryResult>(['me-address'], {
        status: 'found',
        address: saved,
      });
      if (user && user.hasAddress !== true) {
        setAuthenticatedUser({ ...user, hasAddress: true });
      }
      if (isFirstTimeAddress) {
        router.push('/packages');
        return;
      }
      setSavedBanner('Alamat, titik pin Google Maps, dan catatan patokan berhasil disimpan.');
    },
    onError: (err) => {
      setSavedBanner(null);
      setSaveError(err instanceof Error ? err.message : 'Gagal menyimpan alamat');
    },
  });

  if (isBootstrapping) {
    return (
      <div className="rounded-card border border-border bg-card p-6 text-sm text-muted-foreground">
        Memuat sesi...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-card border border-border bg-card p-6 text-sm text-foreground">
        Silakan{' '}
        <Link href="/login" className="font-semibold text-primary underline">
          masuk terlebih dahulu
        </Link>{' '}
        atau{' '}
        <Link href="/register" className="font-semibold text-primary underline">
          daftar akun baru
        </Link>{' '}
        untuk mengatur alamat pengantaran dan titik Google Maps Anda.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-card border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950">
        Halaman alamat hanya tersedia untuk akun pelanggan (USER).
      </div>
    );
  }

  const savedAddress =
    addressQuery.data?.status === 'found' ? addressQuery.data.address : null;
  const savedGoogleMapsUrl = savedAddress
    ? buildGoogleMapsExternalUrl({
        latitude: savedAddress.latitude,
        longitude: savedAddress.longitude,
      })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alamat & Titik Pengantaran"
        description="Pastikan titik pin di Google Maps dan catatan patokan rumah sesuai agar kurir tiba tepat lokasi."
        actions={
          <ButtonLink href="/packages" variant="outline" size="sm">
            Ke Paket Mingguan
          </ButtonLink>
        }
      />

      <div className="w-full space-y-6">

      {addressQuery.isLoading && (
        <div className="rounded-card border border-border bg-card p-4 text-sm text-muted-foreground">
          Memuat alamat tersimpan...
        </div>
      )}

      {addressQuery.isError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {addressQuery.error instanceof Error
            ? addressQuery.error.message
            : 'Gagal memuat alamat'}
        </div>
      )}

      {addressQuery.data?.status === 'missing' && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Belum ada alamat tersimpan. Lengkapi alamat, tentukan titik di Google Maps, dan tambahkan catatan patokan rumah di bawah sebelum checkout.
        </div>
      )}

      {savedAddress && savedGoogleMapsUrl && (
        <div className="rounded-card border border-primary/25 bg-pill p-5 text-sm text-pill-foreground">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                Alamat Aktif: {savedAddress.label}
              </p>
              <p className="text-foreground">
                {savedAddress.street}, {savedAddress.city} {savedAddress.postalCode}
              </p>
              {savedAddress.note && (
                <p className="text-xs font-medium text-pill-foreground sm:text-sm">
                  Patokan kurir: <span className="font-semibold">{savedAddress.note}</span>
                </p>
              )}
              <p className="font-mono text-xs text-muted-foreground">
                Titik Google Maps: {savedAddress.latitude.toFixed(6)},{' '}
                {savedAddress.longitude.toFixed(6)}
              </p>
            </div>
            <a
              href={savedGoogleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center rounded-pill bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-95"
            >
              Lihat di Google Maps
            </a>
          </div>
        </div>
      )}

      {savedBanner && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {savedBanner}
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {saveError}
        </div>
      )}

      <form
        onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
        className="space-y-5 rounded-card border border-border bg-card p-6 shadow-sm sm:p-7"
        noValidate
      >
        <div>
          <label htmlFor="label" className="block text-sm font-semibold text-foreground">
            Label Alamat
          </label>
          <input
            id="label"
            type="text"
            placeholder="Rumah / Kantor / Kost"
            {...register('label')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.label && (
            <p className="mt-1 text-xs font-medium text-red-700">{errors.label.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="street" className="block text-sm font-semibold text-foreground">
            Jalan dan Nomor Rumah
          </label>
          <input
            id="street"
            type="text"
            placeholder="Jl. Slamet Riyadi No. 100, Laweyan"
            {...register('street')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.street && (
            <p className="mt-1 text-xs font-medium text-red-700">{errors.street.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="city" className="block text-sm font-semibold text-foreground">
              Kota
            </label>
            <input
              id="city"
              type="text"
              placeholder="Surakarta"
              {...register('city')}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.city && (
              <p className="mt-1 text-xs font-medium text-red-700">{errors.city.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="postalCode" className="block text-sm font-semibold text-foreground">
              Kode Pos
            </label>
            <input
              id="postalCode"
              type="text"
              placeholder="57141"
              {...register('postalCode')}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {errors.postalCode && (
              <p className="mt-1 text-xs font-medium text-red-700">{errors.postalCode.message}</p>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="note" className="block text-sm font-semibold text-foreground">
              Catatan Patokan Alamat (Opsional)
            </label>
            <span className="text-xs text-muted-foreground">
              {watchedNote.length}/200
            </span>
          </div>
          <textarea
            id="note"
            rows={2}
            maxLength={200}
            placeholder="Contoh: Rumah pagar hijau, dekat pohon mangga, bel di kanan pagar"
            {...register('note')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Catatan ini membantu kurir mengenali ciri lokasi rumah/kantor Anda saat pengantaran.
          </p>
          {errors.note && (
            <p className="mt-1 text-xs font-medium text-red-700">{errors.note.message}</p>
          )}
        </div>

        <GoogleMapPicker
          coordinates={pinCoords}
          addressSearchQuery={combinedSearchAddress}
          onChange={handlePinChange}
        />

        {(errors.latitude || errors.longitude) && (
          <p className="text-xs font-medium text-red-700">
            {errors.latitude?.message ?? errors.longitude?.message}
          </p>
        )}

        <div className="flex justify-center pt-2">
          <Button
            type="submit"
            disabled={isSubmitting || saveMutation.isPending}
            className="w-full justify-center text-center sm:w-auto sm:min-w-[260px]"
          >
            {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Alamat & Titik Peta'}
          </Button>
        </div>
      </form>
      </div>
    </div>
  );
}
