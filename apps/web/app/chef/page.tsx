'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { ChefRecapSession, MealSlot } from '@lokala/shared';
import { SPRING_TAB, TabPanelTransition } from '@/components/motion/primitives';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatMealSlot,
  todayJakartaDateString,
} from '@/lib/format';

function getJakartaClockInfo(now: Date): {
  dateStr: string;
  dateLabel: string;
  timeLabel: string;
  currentSlot: MealSlot;
} {
  const dateStr = todayJakartaDateString(now);
  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);
  const timeLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hour12: false,
  }).format(now);
  const hour = Number(hourStr);
  const currentSlot: MealSlot = Number.isFinite(hour) && hour < 12 ? 'LUNCH' : 'DINNER';
  return { dateStr, dateLabel, timeLabel, currentSlot };
}

function isPendingForChef(session: ChefRecapSession): boolean {
  return session.status === 'SCHEDULED' || session.status === 'IN_PRODUCTION';
}

export default function ChefOrdersPage() {
  const queryClient = useQueryClient();
  const [now, setNow] = useState<Date>(() => new Date());
  const clock = useMemo(() => getJakartaClockInfo(now), [now]);

  // Default sesi mengikuti jam realtime WIB; user tetap bebas klik kiri (Lunch) / kanan (Dinner).
  const [selectedSlot, setSelectedSlot] = useState<MealSlot>(() =>
    getJakartaClockInfo(new Date()).currentSlot,
  );
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const recapQuery = useQuery({
    queryKey: ['chef-recap', clock.dateStr],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/chef/recap', {
        params: { query: { date: clock.dateStr } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat pesanan pelanggan').message);
      }
      return res.data;
    },
    refetchInterval: 30_000,
  });

  const markReadyMutation = useMutation({
    mutationFn: async (orderDayId: string) => {
      setCompletingId(orderDayId);
      const res = await apiClient.POST('/api/v1/chef/days/{id}/ready', {
        params: { path: { id: orderDayId } },
      });
      if (!res.data) {
        throw new Error(
          extractApiError(res.error, 'Gagal menandai pesanan selesai dimasak').message,
        );
      }
      return res.data;
    },
    onSuccess: async () => {
      setCompletingId(null);
      setActionError(null);
      setActionMessage('Pesanan ditandai selesai dan masuk ke daftar pengiriman kurir.');
      await queryClient.invalidateQueries({ queryKey: ['chef-recap'] });
    },
    onError: (err) => {
      setCompletingId(null);
      setActionMessage(null);
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui status pesanan');
    },
  });

  const allPendingSessions = useMemo(
    () => (recapQuery.data?.sessions ?? []).filter(isPendingForChef),
    [recapQuery.data],
  );

  const lunchSessions = useMemo(
    () => allPendingSessions.filter((s) => s.mealSlot === 'LUNCH'),
    [allPendingSessions],
  );

  const dinnerSessions = useMemo(
    () => allPendingSessions.filter((s) => s.mealSlot === 'DINNER'),
    [allPendingSessions],
  );

  const visibleSessions = selectedSlot === 'LUNCH' ? lunchSessions : dinnerSessions;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <Badge tone="pill" className="px-3 py-1 text-xs">
              Dapur Chef
            </Badge>
            <Badge tone="accent" className="px-3 py-1 text-xs">
              Sesi Sekarang: {clock.currentSlot === 'LUNCH' ? 'Lunch' : 'Dinner'}
            </Badge>
          </div>
        }
        title="Pesanan Pelanggan"
        description={`${clock.dateLabel} · ${clock.timeLabel} WIB`}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void recapQuery.refetch()}
            disabled={recapQuery.isFetching}
          >
            {recapQuery.isFetching ? 'Memuat...' : 'Muat Ulang'}
          </Button>
        }
      />

      {/* Pilihan Sesi Kiri (Lunch) dan Kanan (Dinner) */}
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            {
              slot: 'LUNCH' as const,
              sub: 'Sesi Siang',
              title: 'Lunch',
              count: lunchSessions.length,
            },
            {
              slot: 'DINNER' as const,
              sub: 'Sesi Malam',
              title: 'Dinner',
              count: dinnerSessions.length,
            },
          ] as const
        ).map((item) => {
          const isSelected = selectedSlot === item.slot;
          return (
            <button
              key={item.slot}
              type="button"
              onClick={() => setSelectedSlot(item.slot)}
              aria-pressed={isSelected}
              className={`relative flex items-center justify-between rounded-card border px-4 py-3.5 text-left transition-colors sm:px-6 ${
                isSelected
                  ? 'border-primary text-primary-foreground shadow-sm'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="chef-slot-tab-indicator"
                  transition={SPRING_TAB}
                  className="absolute inset-0 rounded-card bg-primary"
                  aria-hidden="true"
                />
              )}
              <div className="relative z-10">
                <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{item.sub}</p>
                <p className="font-heading text-lg font-semibold sm:text-xl">{item.title}</p>
              </div>
              <span
                className={`relative z-10 rounded-pill px-3 py-1 text-sm font-bold ${
                  isSelected
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-pill text-pill-foreground'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {actionMessage && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          {actionMessage}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {actionError}
        </div>
      )}

      <TabPanelTransition tabKey={selectedSlot}>
        {recapQuery.isLoading ? (
          <Card className="border border-border">
            <p className="text-sm text-muted-foreground">Memuat daftar pesanan pelanggan...</p>
          </Card>
      ) : recapQuery.isError ? (
        <Card className="border border-red-300 bg-red-50">
          <p className="text-sm font-medium text-red-900">
            {recapQuery.error instanceof Error
              ? recapQuery.error.message
              : 'Gagal memuat data pesanan'}
          </p>
        </Card>
      ) : visibleSessions.length === 0 ? (
        <Card className="border border-border">
          <p className="text-base font-medium text-foreground">
            Tidak ada pesanan aktif untuk sesi {formatMealSlot(selectedSlot)} hari ini.
          </p>
          <p className="text-sm text-muted-foreground">
            Pesanan yang sudah ditandai selesai dapat dilihat di tab Pesanan Selesai.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleSessions.map((session) => {
            const isBusy = completingId === session.orderDayId && markReadyMutation.isPending;
            const trimmedNote = session.note?.trim() ?? '';

            return (
              <Card
                key={session.orderDayId}
                className="border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-xl font-semibold text-primary">
                        {session.customerName}
                      </h2>
                      <Badge tone="pill" className="px-3 py-1 text-xs">
                        {session.quantity} box
                      </Badge>
                      <Badge tone="accent" className="px-3 py-1 text-xs">
                        {session.packageName}
                      </Badge>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Menu Makanan ({formatMealSlot(session.mealSlot)})
                      </p>
                      {session.items.length > 0 ? (
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {session.items.map((item, idx) => (
                            <li
                              key={`${session.orderDayId}-item-${idx}`}
                              className="rounded-lg border border-border bg-background px-2.5 py-1 text-sm font-medium text-foreground"
                            >
                              {item}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-sm text-muted-foreground">
                          Menu mengikuti paket {session.packageName}
                        </p>
                      )}
                    </div>

                    {trimmedNote !== '' && (
                      <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
                          Catatan Penting
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-red-700">{trimmedNote}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center justify-end">
                    <Button
                      type="button"
                      variant="default"
                      size="default"
                      disabled={isBusy}
                      onClick={() => markReadyMutation.mutate(session.orderDayId)}
                    >
                      {isBusy ? 'Menyimpan...' : 'Selesai'}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      </TabPanelTransition>
    </div>
  );
}
