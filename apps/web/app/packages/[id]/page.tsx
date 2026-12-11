'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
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
  classifyCheckoutError,
  extractApiError,
  formatDayOfWeek,
  formatJakartaDate,
  formatMealSlot,
  formatRupiah,
  formatRupiahDecimal,
  menuPhotoUrl,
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

  const classifiedError = checkoutError ? classifyCheckoutError(checkoutError) : null;
  const packagePhotoSrc = menuPhotoUrl(pkg.imagePath);
  const perSessionExact =
    pkg.price > 0 ? Math.round((pkg.price / 12) * 100) / 100 : 0;
  const selectedSlots = watchedSlots.filter((s) => s.selected);
  const totalSelectedBoxes = selectedSlots.reduce(
    (acc, s) => acc + (Number.isFinite(s.quantity) ? s.quantity : 1),
    0,
  );
  const estimatedFoodTotal = Math.round(perSessionExact * totalSelectedBoxes);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link href="/packages" className="mb-1 inline-block text-xs font-medium text-emerald-700 hover:underline">
            &larr; Kembali ke daftar menu &amp; paket
          </Link>
        }
        title={pkg.name}
        description={`Periode: ${formatJakartaDate(pkg.weekStart)} – ${formatJakartaDate(pkg.weekEnd)} (WIB)`}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-3">
          {packagePhotoSrc ? (
            <img
              src={packagePhotoSrc}
              alt={pkg.name}
              className="h-52 w-full object-cover md:h-full"
            />
          ) : (
            <div className="flex h-44 w-full items-center justify-center bg-slate-100 text-xs font-medium text-slate-500 md:h-full">
              Foto Paket Mingguan
            </div>
          )}
          <div className="flex flex-col justify-between p-5 md:col-span-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Paket 6 Hari &times; 2 Sesi (12 Sesi)
                </span>
                <span className="text-lg font-bold text-emerald-700">
                  {formatRupiah(pkg.price)}
                </span>
              </div>
              {pkg.description && (
                <p className="text-sm text-slate-700">{pkg.description}</p>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Jika tidak memilih semua 12 sesi, harga dihitung proporsional per sesi (
              {formatRupiahDecimal(perSessionExact)} / sesi) dikalikan jumlah sesi &amp; box yang Anda pilih.
            </p>
          </div>
        </div>
      </div>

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
                        {dayMeta.imagePath && (
                          <img
                            src={menuPhotoUrl(dayMeta.imagePath) ?? ''}
                            alt={dayMeta.menuName}
                            className="h-16 w-16 shrink-0 rounded-lg object-cover"
                          />
                        )}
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
                                  {item.menuItemName}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </label>

                      <div className="text-right text-xs font-medium text-emerald-700">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1">
                          Termasuk Paket
                        </span>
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

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="space-y-1 text-xs text-slate-600">
            {selectedSlots.length > 0 ? (
              <p className="text-sm font-semibold text-slate-900">
                Estimasi Makanan ({selectedSlots.length} sesi, {totalSelectedBoxes} box):{' '}
                <span className="text-emerald-700">{formatRupiah(estimatedFoodTotal)}</span>
              </p>
            ) : (
              <p className="text-sm font-medium text-slate-700">
                Pilih minimal 1 hari dan sesi di atas.
              </p>
            )}
            <p>
              Ongkos kirim per sesi (berdasarkan jarak alamat) akan dihitung otomatis oleh server dan
              ditampilkan sebelum pembayaran.
            </p>
          </div>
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
