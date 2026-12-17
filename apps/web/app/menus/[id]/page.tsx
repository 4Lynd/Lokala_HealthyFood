'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  ORDER_DAY_MAX_QUANTITY,
  SingleMenuOrderCreateSchema,
  dateToDayOfWeek,
  jakartaDateTimeToUtc,
  orderDayDateString,
} from '@lokala/shared';
import { PageHeader } from '@/components/page-header';
import { Select } from '@/components/ui/select';
import { apiClient } from '@/lib/api-client';
import {
  classifyCheckoutError,
  extractApiError,
  formatDayOfWeek,
  formatJakartaDate,
  formatRupiah,
  menuPhotoUrl,
  todayJakartaDateString,
} from '@/lib/format';
import { useAuth } from '../../providers';

const SingleOrderFormSchema = z.object({
  orderDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pilih tanggal dan hari pesanan' }),
  mealSlot: z.enum(['LUNCH', 'DINNER']),
  quantity: z
    .number({ invalid_type_error: 'Jumlah box harus berupa angka' })
    .int('Jumlah box harus bilangan bulat')
    .min(1, 'Jumlah box minimal 1')
    .max(ORDER_DAY_MAX_QUANTITY, `Jumlah box maksimal ${ORDER_DAY_MAX_QUANTITY}`),
  note: z.string().max(200, 'Catatan maksimal 200 karakter').optional(),
});

type SingleOrderFormValues = z.infer<typeof SingleOrderFormSchema>;

interface ApiErrorState {
  status: number;
  code: string;
  message: string;
}

function buildAvailableDateOptions(): Array<{ value: string; label: string }> {
  const todayWib = todayJakartaDateString();
  const baseUtc = jakartaDateTimeToUtc(todayWib, '00:00');
  const options: Array<{ value: string; label: string }> = [];

  for (let offset = 0; offset < 14; offset++) {
    const candidate = new Date(baseUtc.getTime() + offset * 24 * 60 * 60 * 1000);
    const dateStr = orderDayDateString(candidate, 1);
    const dow = dateToDayOfWeek(dateStr);
    if (dow >= 1 && dow <= 6) {
      const formattedDate = formatJakartaDate(candidate.toISOString());
      options.push({
        value: dateStr,
        label: `${formatDayOfWeek(dow)}, ${formattedDate}`,
      });
    }
  }
  return options;
}

export default function SingleMenuDetailPage() {
  const params = useParams<{ id: string }>();
  const menuId = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, isBootstrapping } = useAuth();
  const [checkoutError, setCheckoutError] = useState<ApiErrorState | null>(null);

  const dateOptions = useMemo(() => buildAvailableDateOptions(), []);

  const menuQuery = useQuery({
    queryKey: ['single-menu-detail', menuId],
    enabled: !isBootstrapping && user?.role === 'USER' && Boolean(menuId),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/menus/{id}', {
        params: { path: { id: menuId } },
      });
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal memuat detail menu');
        throw new Error(parsed.message);
      }
      return res.data;
    },
  });

  const {
    control,
    register,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<SingleOrderFormValues>({
    resolver: zodResolver(SingleOrderFormSchema),
    defaultValues: {
      orderDate: dateOptions[0]?.value ?? '',
      mealSlot: 'LUNCH',
      quantity: 1,
      note: '',
    },
  });

  const watchedQuantity = watch('quantity');

  const checkoutMutation = useMutation({
    mutationFn: async (values: SingleOrderFormValues) => {
      const payload = SingleMenuOrderCreateSchema.parse({
        singleMenuId: menuId,
        orderDate: values.orderDate,
        mealSlot: values.mealSlot,
        quantity: values.quantity,
        note: values.note?.trim() ? values.note.trim() : null,
      });

      const res = await apiClient.POST('/api/v1/orders', { body: payload });
      if (!res.data) {
        const err = extractApiError(res.error, 'Gagal membuat pesanan');
        const errorObj: ApiErrorState = {
          status: res.response.status,
          code: err.code,
          message: err.message,
        };
        throw errorObj;
      }
      return res.data;
    },
    onSuccess: (order) => {
      setCheckoutError(null);
      router.push(`/orders/${order.id}`);
    },
    onError: (err) => {
      if (
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        'code' in err &&
        'message' in err
      ) {
        setCheckoutError(err as ApiErrorState);
        return;
      }
      setCheckoutError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Gagal membuat pesanan',
      });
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
        untuk memesan menu makanan.
      </div>
    );
  }

  if (user.role !== 'USER') {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Checkout hanya tersedia untuk akun pelanggan (USER).
      </div>
    );
  }

  if (menuQuery.isLoading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Memuat detail menu...
      </div>
    );
  }

  if (menuQuery.isError || !menuQuery.data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <p>
          {menuQuery.error instanceof Error
            ? menuQuery.error.message
            : 'Menu makanan tidak ditemukan'}
        </p>
        <Link
          href="/packages"
          className="mt-3 inline-block font-medium text-emerald-700 underline"
        >
          Kembali ke daftar menu
        </Link>
      </div>
    );
  }

  const menu = menuQuery.data;
  const photoSrc = menuPhotoUrl(menu.imagePath);
  const classifiedError = checkoutError ? classifyCheckoutError(checkoutError) : null;
  const qty = Number.isFinite(watchedQuantity) && watchedQuantity >= 1 ? watchedQuantity : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link
            href="/packages"
            className="mb-1 inline-block text-xs font-medium text-emerald-700 hover:underline"
          >
            &larr; Kembali ke daftar menu &amp; paket
          </Link>
        }
        title={menu.name}
        description="Pesan sekali antar untuk tanggal & sesi makan pilihan Anda."
      />

      {classifiedError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-semibold">{classifiedError.title}</p>
          <p className="mt-1">{classifiedError.message}</p>
          {classifiedError.needsAddressAction && (
            <Link
              href="/address"
              className="mt-3 inline-block rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
            >
              Atur / Perbarui Alamat
            </Link>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-3">
          {photoSrc ? (
            <img
              src={photoSrc}
              alt={menu.name}
              className="h-56 w-full object-cover md:h-full"
            />
          ) : (
            <div className="flex h-48 w-full items-center justify-center bg-slate-100 text-xs font-medium text-slate-500 md:h-full">
              Foto Menu Makanan
            </div>
          )}

          <div className="flex flex-col justify-between p-5 md:col-span-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-xl font-semibold text-slate-900">{menu.name}</h2>
                <span className="text-lg font-bold text-emerald-700">
                  {formatRupiah(menu.price)} / box
                </span>
              </div>
              {menu.description && (
                <p className="text-sm text-slate-600">{menu.description}</p>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Pengantaran tersedia hari Senin–Sabtu sesuai batas jam pemesanan sesi.
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit((values) => {
          setCheckoutError(null);
          checkoutMutation.mutate(values);
        })}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        noValidate
      >
        <h3 className="text-base font-semibold text-slate-900">
          Pilih Jadwal &amp; Jumlah Pesanan
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="single-order-date" className="block text-xs font-semibold text-foreground">
              Tanggal &amp; Hari Pesanan (WIB)
            </label>
            <Controller
              control={control}
              name="orderDate"
              render={({ field }) => (
                <Select
                  id="single-order-date"
                  value={field.value}
                  onChange={field.onChange}
                  options={dateOptions}
                  className="mt-1.5"
                />
              )}
            />
            {errors.orderDate && (
              <p className="mt-1 text-xs text-red-600">{errors.orderDate.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="single-meal-slot" className="block text-xs font-semibold text-foreground">
              Sesi Pesanan
            </label>
            <Controller
              control={control}
              name="mealSlot"
              render={({ field }) => (
                <Select
                  id="single-meal-slot"
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: 'LUNCH', label: 'Makan Siang (LUNCH)' },
                    { value: 'DINNER', label: 'Makan Malam (DINNER)' },
                  ]}
                  className="mt-1.5"
                />
              )}
            />
            {errors.mealSlot && (
              <p className="mt-1 text-xs text-red-600">{errors.mealSlot.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="single-qty" className="block text-xs font-semibold text-slate-700">
              Jumlah Box (1–{ORDER_DAY_MAX_QUANTITY})
            </label>
            <input
              id="single-qty"
              type="number"
              min={1}
              max={ORDER_DAY_MAX_QUANTITY}
              {...register('quantity', { valueAsNumber: true })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
            {errors.quantity && (
              <p className="mt-1 text-xs text-red-600">{errors.quantity.message}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="single-note" className="block text-xs font-semibold text-slate-700">
            Catatan Khusus (Opsional, maks 200 karakter)
          </label>
          <input
            id="single-note"
            type="text"
            maxLength={200}
            placeholder="Contoh: Tanpa sambal, tidak pedas"
            {...register('note')}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {errors.note && <p className="mt-1 text-xs text-red-600">{errors.note.message}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="text-xs text-slate-600">
            <p className="text-sm font-semibold text-slate-900">
              Subtotal Makanan ({qty} box):{' '}
              <span className="text-emerald-700">{formatRupiah(menu.price * qty)}</span>
            </p>
            <p>Ongkos kirim dihitung otomatis oleh server berdasarkan jarak alamat Anda.</p>
          </div>
          <button
            type="submit"
            disabled={checkoutMutation.isPending}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {checkoutMutation.isPending ? 'Membuat Pesanan...' : 'Pesan Sekarang'}
          </button>
        </div>
      </form>
    </div>
  );
}
