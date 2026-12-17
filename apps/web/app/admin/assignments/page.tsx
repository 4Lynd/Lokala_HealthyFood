'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MealSlot } from '@lokala/shared';
import { SPRING_TAB, TabPanelTransition } from '@/components/motion/primitives';
import { Button, ButtonLink } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient, getAccessToken } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatJakartaDateTime,
  formatMealSlot,
  formatOrderDayStatus,
  todayJakartaDateString,
} from '@/lib/format';

type AssignmentsTab = 'assignments' | 'reports';

const TRIP_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Terjadwal',
  IN_PROGRESS: 'Sedang Jalan',
  COMPLETED: 'Trip Selesai',
  CANCELLED: 'Dibatalkan',
};

export default function AdminAssignmentsPage() {
  const queryClient = useQueryClient();
  const todayWib = todayJakartaDateString();

  const [selectedDate, setSelectedDate] = useState<string>(todayWib);
  const [slotFilter, setSlotFilter] = useState<'' | MealSlot>('');
  const [activeTab, setActiveTab] = useState<AssignmentsTab>('assignments');
  const [reportStatusFilter, setReportStatusFilter] = useState<'' | 'DELIVERED' | 'FAILED'>('');
  const [reportCourierFilter, setReportCourierFilter] = useState<string>('');
  const [draftCouriers, setDraftCouriers] = useState<Record<string, string>>({});
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingAssignmentId, setSavingAssignmentId] = useState<string | null>(null);
  const [proofPreview, setProofPreview] = useState<{ stopId: string; url: string } | null>(null);
  const [loadingProofStopId, setLoadingProofStopId] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (proofPreview) {
        URL.revokeObjectURL(proofPreview.url);
      }
    };
  }, [proofPreview]);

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

  const reportsQuery = useQuery({
    queryKey: [
      'admin-delivery-reports',
      selectedDate,
      slotFilter,
      reportStatusFilter,
      reportCourierFilter,
    ],
    enabled: Boolean(selectedDate),
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/assignments/reports', {
        params: {
          query: {
            date: selectedDate,
            ...(slotFilter ? { slot: slotFilter } : {}),
            ...(reportStatusFilter ? { status: reportStatusFilter } : {}),
            ...(reportCourierFilter ? { courierId: reportCourierFilter } : {}),
          },
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat laporan pengiriman').message);
      }
      return res.data;
    },
  });

  const handleViewStopProof = async (stopId: string) => {
    if (proofPreview?.stopId === stopId) {
      URL.revokeObjectURL(proofPreview.url);
      setProofPreview(null);
      return;
    }
    setLoadingProofStopId(stopId);
    setProofError(null);
    try {
      const token = getAccessToken();
      const res = await fetch(
        `/api/v1/admin/assignments/reports/stops/${encodeURIComponent(stopId)}/proof`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      if (!res.ok) {
        throw new Error('Gagal memuat foto bukti pengantaran');
      }
      const blob = await res.blob();
      const nextUrl = URL.createObjectURL(blob);
      setProofPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { stopId, url: nextUrl };
      });
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Gagal memuat foto bukti pengantaran');
    } finally {
      setLoadingProofStopId(null);
    }
  };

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
  const reportData = reportsQuery.data;
  const activeCouriers = couriersQuery.data ?? [];
  const allItems = data?.assignments ?? [];
  const unassignableItems = allItems.filter((item) => item.unassignable);
  const regularItems = allItems.filter((item) => !item.unassignable);
  const reportCount = reportData
    ? reportData.summary.totalDelivered + reportData.summary.totalFailed
    : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Penugasan Kurir & Pengelompokan Otomatis"
        description={
          <>
            Kelompokkan pesanan berstatus <strong>PAID</strong> ke kurir aktif berdasarkan jarak dari
            lokasi dapur dan kapasitas per jadwal (tanggal + sesi), atau pindahkan kurir secara
            manual.
          </>
        }
        actions={
          <ButtonLink href="/admin/users" variant="outline" size="sm">
            Kelola Akun Kurir ({activeCouriers.length} aktif)
          </ButtonLink>
        }
      />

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
              <Select
                id="assign-slot"
                value={slotFilter}
                onChange={(val) => {
                  if (val === '' || val === 'LUNCH' || val === 'DINNER') {
                    setSlotFilter(val);
                  }
                }}
                options={[
                  { value: '', label: 'Kedua Sesi (LUNCH & DINNER)' },
                  { value: 'LUNCH', label: 'Makan Siang (LUNCH)' },
                  { value: 'DINNER', label: 'Makan Malam (DINNER)' },
                ]}
                className="mt-1"
              />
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
            {activeTab === 'assignments' && (
              <Button
                type="button"
                onClick={() => generateMutation.mutate()}
                disabled={generateMutation.isPending || !selectedDate}
              >
                {generateMutation.isPending
                  ? 'Mengelompokkan Rute...'
                  : 'Kelompokkan & Tugaskan Otomatis'}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Tab Navigasi: Penugasan Kurir vs Laporan Pengiriman */}
      <div
        role="tablist"
        aria-label="Menu penugasan dan laporan pengiriman kurir"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-1.5 sm:grid-cols-2"
      >
        {(
          [
            {
              id: 'assignments' as const,
              label: `Penugasan Kurir${data ? ` (${allItems.length})` : ''}`,
            },
            {
              id: 'reports' as const,
              label: `Laporan Pengiriman${reportCount !== null ? ` (${reportCount})` : ''}`,
            },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={
                isActive
                  ? 'relative min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors'
                  : 'relative min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/60'
              }
            >
              {isActive && (
                <motion.span
                  layoutId="admin-assignments-tab-indicator"
                  transition={SPRING_TAB}
                  className="absolute inset-0 rounded-xl bg-primary shadow-sm"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <TabPanelTransition tabKey={activeTab} className="space-y-6">
        {activeTab === 'assignments' ? (
          <>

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
                            <Select
                              id={`select-courier-${item.id}`}
                              ariaLabel={`Pilih kurir untuk ${item.customerEmail}`}
                              value={selectedCourierId}
                              onChange={(val) =>
                                setDraftCouriers((prev) => ({
                                  ...prev,
                                  [item.orderDayId]: val,
                                }))
                              }
                              options={activeCouriers.map((courier) => ({
                                value: courier.id,
                                label: courier.email,
                              }))}
                              className="min-w-[200px]"
                            />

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
          </>
        ) : (
          <div className="space-y-6">
            {/* Filter Tambahan Laporan */}
            <Card className="border border-border bg-card">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="report-status"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Filter Status Pengiriman
                  </label>
                  <Select
                    id="report-status"
                    value={reportStatusFilter}
                    onChange={(val) => {
                      if (val === '' || val === 'DELIVERED' || val === 'FAILED') {
                        setReportStatusFilter(val);
                      }
                    }}
                    options={[
                      { value: '', label: 'Semua Status (Terkirim & Tidak Terkirim)' },
                      { value: 'DELIVERED', label: 'Hanya Terkirim' },
                      { value: 'FAILED', label: 'Hanya Tidak Terkirim' },
                    ]}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label
                    htmlFor="report-courier"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Filter Kurir
                  </label>
                  <Select
                    id="report-courier"
                    value={reportCourierFilter}
                    onChange={(val) => setReportCourierFilter(val)}
                    options={[
                      { value: '', label: 'Semua Kurir' },
                      ...activeCouriers.map((courier) => ({
                        value: courier.id,
                        label: courier.email,
                      })),
                    ]}
                    className="mt-1"
                  />
                </div>
              </div>
            </Card>

            {proofError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
              >
                {proofError}
              </div>
            )}

            {reportsQuery.isLoading && (
              <Card className="border border-border">
                <p className="text-sm text-muted-foreground">Memuat laporan pengiriman kurir...</p>
              </Card>
            )}

            {reportsQuery.isError && (
              <div
                role="alert"
                className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
              >
                {reportsQuery.error instanceof Error
                  ? reportsQuery.error.message
                  : 'Gagal memuat laporan pengiriman'}
              </div>
            )}

            {reportData && (
              <>
                {/* Ringkasan Laporan Pengiriman */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl border border-border bg-pill p-4">
                    <p className="text-xs font-semibold text-pill-foreground">Terkirim</p>
                    <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                      {reportData.summary.totalDelivered} stop
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">Tidak Terkirim</p>
                    <p className="mt-1 font-heading text-2xl font-semibold text-red-800">
                      {reportData.summary.totalFailed} stop
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">Total Box Terkirim</p>
                    <p className="mt-1 font-heading text-2xl font-semibold text-primary">
                      {reportData.summary.totalBoxesDelivered} box
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground">Trip Selesai</p>
                    <p className="mt-1 font-heading text-2xl font-semibold text-foreground">
                      {reportData.summary.totalCompletedTrips} trip
                    </p>
                  </div>
                </div>

                {/* Ringkasan Trip Kurir */}
                {reportData.trips.length > 0 && (
                  <section aria-labelledby="report-trips-heading" className="space-y-3">
                    <h2
                      id="report-trips-heading"
                      className="font-heading text-2xl font-semibold text-primary"
                    >
                      Ringkasan Trip Kurir ({reportData.trips.length})
                    </h2>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {reportData.trips.map((trip) => (
                        <Card key={trip.id} className="border border-border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded-pill bg-pill px-3 py-1 text-xs font-semibold text-pill-foreground">
                              {formatMealSlot(trip.mealSlot)}
                            </span>
                            <span
                              className={
                                trip.status === 'COMPLETED'
                                  ? 'rounded-pill bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900'
                                  : 'rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground'
                              }
                            >
                              {TRIP_STATUS_LABELS[trip.status] ?? trip.status}
                            </span>
                          </div>
                          <p className="mt-2 font-heading text-lg font-semibold text-foreground">
                            {trip.courierName ? `${trip.courierName} (${trip.courierEmail})` : trip.courierEmail}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Stop: <strong className="text-foreground">{trip.deliveredStops} terkirim</strong>
                            {trip.failedStops > 0 ? (
                              <>
                                {' '}
                                · <strong className="text-red-800">{trip.failedStops} gagal</strong>
                              </>
                            ) : null}{' '}
                            dari {trip.totalStops} stop
                            {trip.selectedRoute ? ` · Rute Opsi ${trip.selectedRoute}` : ''}
                          </p>
                          {trip.completedAt && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Selesai trip: {formatJakartaDateTime(trip.completedAt)}
                            </p>
                          )}
                        </Card>
                      ))}
                    </div>
                  </section>
                )}

                {/* Daftar Detail Kiriman Selesai / Tidak Terkirim */}
                <section aria-labelledby="report-items-heading" className="space-y-4">
                  <h2
                    id="report-items-heading"
                    className="font-heading text-2xl font-semibold text-primary"
                  >
                    Daftar Laporan Pengiriman ({reportData.items.length})
                  </h2>

                  {reportData.items.length === 0 ? (
                    <Card className="border border-border">
                      <CardTitle className="text-xl text-primary">
                        Belum Ada Laporan Pengiriman
                      </CardTitle>
                      <CardDescription>
                        Belum ada kiriman berstatus Terkirim atau Tidak Terkirim pada tanggal{' '}
                        {reportData.date} WIB.
                      </CardDescription>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {reportData.items.map((item) => {
                        const isDelivered = item.status === 'DELIVERED';
                        const stopId = item.stopId;
                        const isPreviewOpen =
                          stopId !== null && proofPreview?.stopId === stopId;

                        return (
                          <Card key={item.orderDayId} className="border border-border p-5">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge tone="pill">
                                    {formatDayOfWeek(item.dayOfWeek)} ·{' '}
                                    {item.mealSlot === 'LUNCH' ? 'Siang (LUNCH)' : 'Malam (DINNER)'}
                                  </Badge>
                                  <span className="rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                                    {item.quantity} box
                                  </span>
                                  <span
                                    className={
                                      isDelivered
                                        ? 'rounded-pill bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900'
                                        : 'rounded-pill bg-red-100 px-3 py-1 text-xs font-semibold text-red-900'
                                    }
                                  >
                                    {formatOrderDayStatus(item.status)}
                                  </span>
                                  {item.tripStatus && (
                                    <span className="rounded-pill bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                                      {TRIP_STATUS_LABELS[item.tripStatus] ?? item.tripStatus}
                                    </span>
                                  )}
                                </div>

                                <p className="font-heading text-lg font-semibold text-foreground">
                                  {item.customerName
                                    ? `${item.customerName} (${item.customerEmail})`
                                    : item.customerEmail}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  Lokasi:{' '}
                                  <strong className="text-foreground">
                                    {item.addressLabel ?? 'Alamat'} ({item.city ?? '-'})
                                  </strong>
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  Kurir:{' '}
                                  <strong className="text-foreground">
                                    {item.courierName
                                      ? `${item.courierName} (${item.courierEmail ?? '-'})`
                                      : (item.courierEmail ?? 'Belum tercatat')}
                                  </strong>
                                </p>
                                {item.deliveredAt && (
                                  <p className="text-xs text-muted-foreground">
                                    Waktu konfirmasi kurir:{' '}
                                    <strong className="text-foreground">
                                      {formatJakartaDateTime(item.deliveredAt)}
                                    </strong>
                                  </p>
                                )}
                                {!isDelivered && item.failedReason && (
                                  <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                                    Alasan tidak terkirim: <strong>{item.failedReason}</strong>
                                  </p>
                                )}
                              </div>

                              {item.hasProofPhoto && stopId !== null && (
                                <div className="flex shrink-0 items-center">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={loadingProofStopId === stopId}
                                    onClick={() => handleViewStopProof(stopId)}
                                  >
                                    {loadingProofStopId === stopId
                                      ? 'Memuat Foto...'
                                      : isPreviewOpen
                                        ? 'Tutup Foto Bukti'
                                        : 'Lihat Foto Bukti'}
                                  </Button>
                                </div>
                              )}
                            </div>

                            {isPreviewOpen && proofPreview && (
                              <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-3">
                                <p className="mb-2 text-xs font-semibold text-foreground">
                                  Foto Bukti Pengantaran
                                </p>
                                <img
                                  src={proofPreview.url}
                                  alt={`Foto bukti pengantaran ${item.customerEmail}`}
                                  className="max-h-80 w-auto rounded-xl border border-border object-contain"
                                />
                              </div>
                            )}
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}
      </TabPanelTransition>
    </div>
  );
}
