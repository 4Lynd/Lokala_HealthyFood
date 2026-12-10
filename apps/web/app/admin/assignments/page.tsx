'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MealSlot } from '@lokala/shared';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatMealSlot,
  formatOrderDayStatus,
  todayJakartaDateString,
} from '@/lib/format';

export default function AdminAssignmentsPage() {
  const queryClient = useQueryClient();
  const todayWib = todayJakartaDateString();

  const [selectedDate, setSelectedDate] = useState<string>(todayWib);
  const [slotFilter, setSlotFilter] = useState<'' | MealSlot>('');
  const [draftCouriers, setDraftCouriers] = useState<Record<string, string>>({});
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingAssignmentId, setSavingAssignmentId] = useState<string | null>(null);

  const couriersQuery = useQuery({
    queryKey: ['admin-active-couriers'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/users', {
        params: { query: { role: 'COURIER', isActive: 'true' } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar kurir aktif').message);
      }
      return res.data;
    },
  });

  const assignmentsQuery = useQuery({
    queryKey: ['admin-assignments', selectedDate, slotFilter],
    enabled: Boolean(selectedDate),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/assignments', {
        params: {
          query: {
            date: selectedDate,
            ...(slotFilter ? { slot: slotFilter } : {}),
          },
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat penugasan kurir').message);
      }
      return res.data;
    },
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.POST('/api/v1/admin/assignments/generate', {
        body: {
          date: selectedDate,
          slot: slotFilter ? slotFilter : null,
        },
      });
      if (!res.data) {
        throw new Error(
          extractApiError(res.error, 'Gagal menjalankan pengelompokan otomatis').message,
        );
      }
      return res.data;
    },
    onSuccess: async (result) => {
      setErrorMessage(null);
      setNoticeMessage(
        `Pengelompokan otomatis tanggal ${result.date} selesai: ${result.totalAssignable} sesi layak antar (${result.totalBoxes} box), ${result.totalUnassignable} sesi tidak dapat ditugaskan.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-assignments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
      ]);
    },
    onError: (err) => {
      setNoticeMessage(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menjalankan pengelompokan otomatis',
      );
    },
  });

  const moveCourierMutation = useMutation({
    mutationFn: async (args: { assignmentId: string; courierId: string }) => {
      setSavingAssignmentId(args.assignmentId);
      const res = await apiClient.PATCH('/api/v1/admin/assignments/{id}', {
        params: { path: { id: args.assignmentId } },
        body: { courierId: args.courierId },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memindahkan kurir').message);
      }
      return res.data;
    },
    onSuccess: async (updated) => {
      setSavingAssignmentId(null);
      setErrorMessage(null);
      setNoticeMessage(
        `Penugasan berhasil dipindahkan secara manual ke kurir ${updated.courierEmail ?? updated.courierId} (tidak akan ditimpa generate ulang).`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-assignments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
      ]);
    },
    onError: (err) => {
      setSavingAssignmentId(null);
      setNoticeMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memindahkan kurir');
    },
  });

  const data = assignmentsQuery.data;
  const activeCouriers = couriersQuery.data ?? [];
  const allItems = data?.assignments ?? [];
  const unassignableItems = allItems.filter((item) => item.unassignable);
  const regularItems = allItems.filter((item) => !item.unassignable);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-semibold text-primary sm:text-4xl">
            Penugasan Kurir &amp; Pengelompokan Otomatis
          </h1>
          <p className="mt-1.5 max-w-3xl text-base text-muted-foreground">
            Kelompokkan pesanan berstatus <strong>PAID</strong> ke kurir aktif berdasarkan jarak dari
            lokasi dapur dan kapasitas per jadwal (tanggal + sesi), atau pindahkan kurir secara
            manual.
          </p>
        </div>

        <ButtonLink href="/admin/users" variant="outline" size="sm">
          Kelola Akun Kurir ({activeCouriers.length} aktif)
        </ButtonLink>
      </div>

      {/* Kontrol Tanggal, Sesi, dan Tombol Generate Otomatis */}
      <Card className="border border-border bg-muted/60">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="assign-date" className="block text-xs font-semibold text-foreground">
                Tanggal Pengantaran (WIB)
              </label>
              <input
                id="assign-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || todayWib)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground"
              />
            </div>

            <div>
              <label htmlFor="assign-slot" className="block text-xs font-semibold text-foreground">
                Filter / Target Sesi
              </label>
              <select
                id="assign-slot"
                value={slotFilter}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === '' || v === 'LUNCH' || v === 'DINNER') {
                    setSlotFilter(v);
                  }
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground"
              >
                <option value="">Kedua Sesi (LUNCH &amp; DINNER)</option>
                <option value="LUNCH">Makan Siang (LUNCH)</option>
                <option value="DINNER">Makan Malam (DINNER)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedDate(todayWib)}
            >
              Hari Ini (WIB)
            </Button>
            <Button
              type="button"
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending || !selectedDate}
            >
              {generateMutation.isPending
                ? 'Mengelompokkan Rute...'
                : 'Kelompokkan & Tugaskan Otomatis'}
            </Button>
          </div>
        </div>
      </Card>

      {activeCouriers.length === 0 && !couriersQuery.isLoading && (
        <div className="flex flex-col justify-between gap-3 rounded-card border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 sm:flex-row sm:items-center">
          <p>
            <strong>Belum ada akun kurir aktif.</strong> Tambahkan atau aktifkan minimal satu akun
            berperan <code className="rounded bg-white px-1.5 py-0.5 text-xs">COURIER</code> sebelum
            menjalankan penugasan otomatis.
          </p>
          <ButtonLink href="/admin/users" variant="default" size="sm">
            Tambah Akun Kurir
          </ButtonLink>
        </div>
      )}

      {noticeMessage && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {noticeMessage}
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

      {assignmentsQuery.isLoading && (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat daftar penugasan kurir...</p>
        </Card>
      )}

      {assignmentsQuery.isError && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
        >
          {assignmentsQuery.error instanceof Error
            ? assignmentsQuery.error.message
            : 'Gagal memuat penugasan kurir'}
        </div>
      )}

      {data && (
        <>
          {/* Ringkasan Angka */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-border bg-pill p-4">
              <p className="text-xs font-semibold text-pill-foreground">Sudah Ditugaskan</p>
              <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                {data.totalAssigned} stop
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">Belum Ditugaskan</p>
              <p className="mt-1 font-heading text-2xl font-semibold text-foreground">
                {data.totalUnassigned} stop
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">Tidak Dapat Ditugaskan</p>
              <p className="mt-1 font-heading text-2xl font-semibold text-red-800">
                {data.totalUnassignable} stop
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-medium text-muted-foreground">Total Volume Box</p>
              <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                {data.totalBoxes} box
              </p>
            </div>
          </div>

          {/* Daftar Sesi Unassignable */}
          {unassignableItems.length > 0 && (
            <section aria-labelledby="unassignable-heading" className="space-y-3">
              <h2
                id="unassignable-heading"
                className="font-heading text-2xl font-semibold text-red-900"
              >
                Perlu Perhatian: Sesi Tidak Dapat Ditugaskan ({unassignableItems.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {unassignableItems.map((item) => (
                  <Card
                    key={item.orderDayId}
                    className="border border-amber-300 bg-amber-50 p-5 text-amber-950"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-pill bg-amber-200 px-3 py-1 text-xs font-semibold text-amber-950">
                        {formatMealSlot(item.mealSlot)} · {item.quantity} box
                      </span>
                      <span className="font-mono text-xs text-amber-900">
                        Order #{item.orderId.slice(0, 10)}
                      </span>
                    </div>
                    <p className="font-semibold text-amber-950">{item.customerEmail}</p>
                    <p className="text-sm text-amber-900">
                      Alasan: <strong>{item.reason ?? 'Tidak memenuhi syarat penugasan'}</strong>
                    </p>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* Daftar Penugasan & Pindah Kurir Manual */}
          <section aria-labelledby="assigned-list-heading" className="space-y-4">
            <h2
              id="assigned-list-heading"
              className="font-heading text-2xl font-semibold text-primary"
            >
              Daftar Titik Pengantaran ({regularItems.length})
            </h2>

            {regularItems.length === 0 ? (
              <Card className="border border-border">
                <CardTitle className="text-xl text-primary">
                  Belum Ada Pengantaran pada Tanggal Ini
                </CardTitle>
                <CardDescription>
                  Tidak ada sesi pesanan berstatus PAID yang aktif pada tanggal {data.date} WIB.
                </CardDescription>
              </Card>
            ) : (
              <div className="space-y-3">
                {regularItems.map((item) => {
                  const selectedCourierId =
                    draftCouriers[item.orderDayId] ?? item.courierId ?? '';

                  return (
                    <Card key={item.orderDayId} className="border border-border p-5">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="pill">
                              {formatDayOfWeek(item.dayOfWeek)} ·{' '}
                              {item.mealSlot === 'LUNCH' ? 'Siang (LUNCH)' : 'Malam (DINNER)'}
                            </Badge>
                            <span className="rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                              {item.quantity} box (1 stop)
                            </span>
                            <span className="rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                              {formatOrderDayStatus(item.status)}
                            </span>
                            {item.assigned && (
                              <span
                                className={
                                  item.isManual
                                    ? 'rounded-pill bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground'
                                    : 'rounded-pill bg-pill px-3 py-1 text-xs font-semibold text-pill-foreground'
                                }
                              >
                                {item.isManual ? 'Edit Manual (Terkunci)' : 'Otomatis Sistem'}
                              </span>
                            )}
                          </div>

                          <p className="font-heading text-lg font-semibold text-foreground">
                            {item.customerEmail}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Lokasi:{' '}
                            <strong className="text-foreground">
                              {item.addressLabel ?? 'Alamat'} ({item.city ?? '-'})
                            </strong>
                            {item.distanceKm !== null
                              ? ` · Jarak lurus ${item.distanceKm} km dari dapur`
                              : ''}
                          </p>
                        </div>

                        {item.assigned && item.id ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <label
                              htmlFor={`select-courier-${item.id}`}
                              className="sr-only"
                            >
                              Pilih kurir untuk {item.customerEmail}
                            </label>
                            <select
                              id={`select-courier-${item.id}`}
                              value={selectedCourierId}
                              onChange={(e) =>
                                setDraftCouriers((prev) => ({
                                  ...prev,
                                  [item.orderDayId]: e.target.value,
                                }))
                              }
                              className="min-h-[44px] rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                            >
                              {activeCouriers.map((courier) => (
                                <option key={courier.id} value={courier.id}>
                                  {courier.email}
                                </option>
                              ))}
                            </select>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                !selectedCourierId ||
                                selectedCourierId === item.courierId ||
                                (moveCourierMutation.isPending && savingAssignmentId === item.id)
                              }
                              onClick={() =>
                                moveCourierMutation.mutate({
                                  assignmentId: item.id,
                                  courierId: selectedCourierId,
                                })
                              }
                            >
                              {moveCourierMutation.isPending && savingAssignmentId === item.id
                                ? 'Menyimpan...'
                                : 'Pindahkan Kurir'}
                            </Button>
                          </div>
                        ) : (
                          <div className="text-sm font-medium text-amber-950">
                            Belum ditugaskan — klik{' '}
                            <strong>&ldquo;Kelompokkan &amp; Tugaskan Otomatis&rdquo;</strong> di
                            atas.
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
