'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  ORDER_DAY_MAX_QUANTITY,
  OrderCreateSchema,
  OrderNoteSchema,
  type MealSlot,
} from '@lokala/shared';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatJakartaDate,
  formatMealSlot,
  formatRupiah,
} from '@/lib/format';
import { useAuth } from '../../providers';

const CheckoutSlotFormSchema = z.object({
  dayOfWeek: z.number().int().min(1).max(6),
  mealSlot: z.enum(['LUNCH', 'DINNER']),
  selected: z.boolean(),
  quantity: z
    .number({ invalid_type_error: 'Jumlah box harus berupa angka' })
    .int('Jumlah box harus bilangan bulat')
    .min(1, 'Jumlah box minimal 1')
    .max(ORDER_DAY_MAX_QUANTITY, `Jumlah box maksimal ${ORDER_DAY_MAX_QUANTITY}`),
  note: z
    .string()
    .max(200, 'Catatan maksimal 200 karakter')
    .optional(),
});

const CheckoutFormSchema = z
  .object({
    slots: z.array(CheckoutSlotFormSchema),
  })
  .refine((data) => data.slots.some((s) => s.selected), {
    message: 'Minimal satu hari dan sesi harus dipilih',
    path: ['slots'],
  });

type CheckoutFormValues = z.infer<typeof CheckoutFormSchema>;

interface ApiErrorState {
  status: number;
  code: string;
  message: string;
}

export default function PackageDetailCheckoutPage() {
  const params = useParams<{ id: string }>();
  const packageId = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, isBootstrapping } = useAuth();
  const [checkoutError, setCheckoutError] = useState<ApiErrorState | null>(null);

  const packagesQuery = useQuery({
    queryKey: ['packages-published'],
    enabled: !isBootstrapping && user?.role === 'USER',
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/packages');
      if (!res.data) {
        const parsed = extractApiError(res.error, 'Gagal memuat detail paket');
        throw new Error(parsed.message);
      }
      return res.data;
    },
  });

  const pkg = useMemo(() => {
    if (!packagesQuery.data) return null;
    return packagesQuery.data.find((p) => p.id === packageId) ?? null;
  }, [packagesQuery.data, packageId]);

  // Satu baris unik per (dayOfWeek 1-6, mealSlot LUNCH/DINNER) sehingga sesi duplikat mustahil dipilih.
  const sortedPackageDays = useMemo(() => {
    if (!pkg) return [];
    const slotOrder: Record<MealSlot, number> = { LUNCH: 0, DINNER: 1 };
    return [...pkg.packageDays]
      .filter((d) => d.dayOfWeek >= 1 && d.dayOfWeek <= 6)
      .sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        return slotOrder[a.mealSlot] - slotOrder[b.mealSlot];
      });
  }, [pkg]);

  const formValues = useMemo<CheckoutFormValues>(
    () => ({
      slots: sortedPackageDays.map((day) => ({
        dayOfWeek: day.dayOfWeek,
        mealSlot: day.mealSlot,
        selected: false,
        quantity: 1,
        note: '',
      })),
    }),
    [sortedPackageDays],
  );

  const {
    control,
    register,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(CheckoutFormSchema),
    values: formValues,
  });

  const { fields } = useFieldArray({
    control,
    name: 'slots',
  });

  const watchedSlots = watch('slots');

  const checkoutMutation = useMutation({
    mutationFn: async (values: CheckoutFormValues) => {
      const selectedSlots = values.slots.filter((s) => s.selected);
      const orderPayload = OrderCreateSchema.parse({
        weeklyPackageId: packageId,
        days: selectedSlots.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          mealSlot: s.mealSlot,
          quantity: s.quantity,
        })),
      });

      const orderRes = await apiClient.POST('/api/v1/orders', {
        body: orderPayload,
      });

      if (!orderRes.data) {
        const err = extractApiError(orderRes.error, 'Gagal membuat pesanan');
        const errorObj: ApiErrorState = {
          status: orderRes.response.status,
          code: err.code,
          message: err.message,
        };
        throw errorObj;
      }

      const createdOrder = orderRes.data;

      // Simpan catatan per sesi bila user mengisinya.
      for (const slot of selectedSlots) {
        const trimmedNote = slot.note?.trim() ?? '';
        if (!trimmedNote) continue;
        const parsedNote = OrderNoteSchema.parse({ note: trimmedNote });
        const matchedDay = createdOrder.orderDays.find(
          (od) => od.dayOfWeek === slot.dayOfWeek && od.mealSlot === slot.mealSlot,
        );
        if (matchedDay) {
          await apiClient.PUT('/api/v1/orders/{id}/days/{dayId}/note', {
            params: { path: { id: createdOrder.id, dayId: matchedDay.id } },
            body: parsedNote,
          });
        }
      }

      return createdOrder;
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
        const apiErr = err as ApiErrorState;
        setCheckoutError(apiErr);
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
        untuk memesan paket.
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

  if (packagesQuery.isLoading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Memuat detail paket...
      </div>
    );
  }

  if (packagesQuery.isError) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700"
      >
        {packagesQuery.error instanceof Error
          ? packagesQuery.error.message
          : 'Gagal memuat paket'}
      </div>
    );
  }

  if (!pkg) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-700">
        <p>Paket mingguan tidak ditemukan atau belum dipublikasikan.</p>
        <Link
          href="/packages"
          className="mt-3 inline-block font-medium text-emerald-700 underline"
        >
          Kembali ke daftar paket
        </Link>
      </div>
    );
  }

  const needsAddressAction =
    checkoutError?.status === 409 &&
    (checkoutError.message.toLowerCase().includes('alamat') ||
      checkoutError.message.toLowerCase().includes('jangkauan'));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/packages" className="text-xs font-medium text-emerald-700 hover:underline">
            &larr; Kembali ke daftar paket
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">{pkg.name}</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Periode: {formatJakartaDate(pkg.weekStart)} – {formatJakartaDate(pkg.weekEnd)} (WIB)
          </p>
        </div>
      </div>

      {checkoutError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-semibold">
            Pesanan tidak dapat diproses ({checkoutError.code})
          </p>
          <p className="mt-1">{checkoutError.message}</p>
          {needsAddressAction && (
            <Link
              href="/address"
              className="mt-3 inline-block rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
            >
              Atur / Perbarui Alamat
            </Link>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit((values) => {
          setCheckoutError(null);
          checkoutMutation.mutate(values);
        })}
        className="space-y-4"
        noValidate
      >
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Pilih Hari (Senin–Sabtu), Sesi, &amp; Jumlah Box
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Anda boleh memilih satu sesi saja (LUNCH atau DINNER) atau kedua-duanya di hari yang sama.
            Total harga dan ongkos kirim per sesi dihitung oleh server saat checkout.
          </p>

          {sortedPackageDays.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              Paket ini belum memiliki jadwal hari/sesi yang tersedia.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {fields.map((field, index) => {
                const dayMeta = sortedPackageDays[index];
                if (!dayMeta) return null;
                const isSelected = Boolean(watchedSlots[index]?.selected);
                const slotErr = errors.slots?.[index];

                return (
                  <div
                    key={field.id}
                    className={`rounded-lg border p-4 transition ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          {...register(`slots.${index}.selected`)}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {formatDayOfWeek(dayMeta.dayOfWeek)}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {formatMealSlot(dayMeta.mealSlot)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-sm text-slate-800">{dayMeta.menuName}</p>
                          {dayMeta.description && (
                            <p className="mt-0.5 text-xs text-slate-500">{dayMeta.description}</p>
                          )}
                          {dayMeta.packageItems.length > 0 && (
                            <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-slate-600">
                              {dayMeta.packageItems.map((item) => (
                                <li
                                  key={item.id}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5"
                                >
                                  {item.menuItemName} ({formatRupiah(item.itemPrice)})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </label>

                      <div className="text-right text-sm font-semibold text-slate-900">
                        {dayMeta.price > 0 ? (
                          <span>{formatRupiah(dayMeta.price)} / box (sesi)</span>
                        ) : (
                          <span className="text-amber-700">Harga sesi belum diatur</span>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-3">
                        <div>
                          <label
                            htmlFor={`qty-${index}`}
                            className="block text-xs font-medium text-slate-700"
                          >
                            Jumlah Box (1–{ORDER_DAY_MAX_QUANTITY})
                          </label>
                          <input
                            id={`qty-${index}`}
                            type="number"
                            min={1}
                            max={ORDER_DAY_MAX_QUANTITY}
                            {...register(`slots.${index}.quantity`, {
                              valueAsNumber: true,
                            })}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
                          />
                          {slotErr?.quantity && (
                            <p className="mt-1 text-xs text-red-600">
                              {slotErr.quantity.message}
                            </p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`note-${index}`}
                            className="block text-xs font-medium text-slate-700"
                          >
                            Catatan Khusus Sesi Ini (opsional, maks 200 karakter)
                          </label>
                          <input
                            id={`note-${index}`}
                            type="text"
                            maxLength={200}
                            placeholder="Contoh: Tanpa kacang, tidak pedas"
                            {...register(`slots.${index}.note`)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-600 focus:outline-none"
                          />
                          {slotErr?.note && (
                            <p className="mt-1 text-xs text-red-600">{slotErr.note.message}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {errors.slots?.root?.message && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {errors.slots.root.message}
            </p>
          )}
          {typeof errors.slots?.message === 'string' && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {errors.slots.message}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs text-slate-600">
            Harga final per box dan ongkos kirim per sesi (berdasarkan jarak alamat) akan dihitung
            otomatis oleh server dan ditampilkan di halaman rincian pesanan sebelum Anda membayar.
          </p>
          <button
            type="submit"
            disabled={checkoutMutation.isPending || sortedPackageDays.length === 0}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {checkoutMutation.isPending ? 'Membuat Pesanan...' : 'Buat Pesanan'}
          </button>
        </div>
      </form>
    </div>
  );
}
