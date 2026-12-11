'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ChefRecapSession, MealSlot } from '@lokala/shared';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import {
  extractApiError,
  formatJakartaDate,
  formatMealSlot,
  formatOrderDayStatus,
  todayJakartaDateString,
} from '@/lib/format';

function isCompletedByChef(session: ChefRecapSession): boolean {
  return (
    session.status === 'READY' ||
    session.status === 'OUT_FOR_DELIVERY' ||
    session.status === 'DELIVERED' ||
    session.status === 'FAILED'
  );
}

export default function ChefCompletedOrdersPage() {
  const [selectedDate, setSelectedDate] = useState<string>(() => todayJakartaDateString());
  const [slotFilter, setSlotFilter] = useState<'ALL' | MealSlot>('ALL');
  const [searchName, setSearchName] = useState('');

  const recapQuery = useQuery({
    queryKey: ['chef-recap', selectedDate],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/chef/recap', {
        params: { query: { date: selectedDate } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat riwayat pesanan selesai').message);
      }
      return res.data;
    },
    enabled: Boolean(selectedDate),
  });

  const completedSessions = useMemo(
    () => (recapQuery.data?.sessions ?? []).filter(isCompletedByChef),
    [recapQuery.data],
  );

  const lunchCount = useMemo(
    () => completedSessions.filter((s) => s.mealSlot === 'LUNCH').length,
    [completedSessions],
  );

  const dinnerCount = useMemo(
    () => completedSessions.filter((s) => s.mealSlot === 'DINNER').length,
    [completedSessions],
  );

  const filteredSessions = useMemo(() => {
    const q = searchName.trim().toLowerCase();
    return completedSessions.filter((s) => {
      if (slotFilter !== 'ALL' && s.mealSlot !== slotFilter) return false;
      if (q && !s.customerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [completedSessions, slotFilter, searchName]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Badge tone="pill" className="mb-1.5 px-3 py-1 text-xs">
            Dapur Chef
          </Badge>
        }
        title="Pesanan Selesai"
        description={`Menampilkan pesanan selesai dimasak pada ${formatJakartaDate(`${selectedDate}T00:00:00Z`)}.`}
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

      {/* Filter Tanggal (lacak masa lampau) & Pencarian Nama */}
      <Card className="border border-border bg-card">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
            <span>Pilih Tanggal</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="min-h-[44px] rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-normal text-foreground"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
            <span>Cari Nama Pemesan</span>
            <input
              type="search"
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
              placeholder="Ketik nama pelanggan..."
              className="min-h-[44px] rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-normal text-foreground"
            />
          </label>

          <div className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
            <span>Filter Sesi</span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setSlotFilter('ALL')}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  slotFilter === 'ALL'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-muted'
                }`}
              >
                Semua ({completedSessions.length})
              </button>
              <button
                type="button"
                onClick={() => setSlotFilter('LUNCH')}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  slotFilter === 'LUNCH'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-muted'
                }`}
              >
                Lunch ({lunchCount})
              </button>
              <button
                type="button"
                onClick={() => setSlotFilter('DINNER')}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  slotFilter === 'DINNER'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-muted'
                }`}
              >
                Dinner ({dinnerCount})
              </button>
            </div>
          </div>
        </div>
      </Card>

      {recapQuery.isLoading ? (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat riwayat pesanan selesai...</p>
        </Card>
      ) : recapQuery.isError ? (
        <Card className="border border-red-300 bg-red-50">
          <p className="text-sm font-medium text-red-900">
            {recapQuery.error instanceof Error
              ? recapQuery.error.message
              : 'Gagal memuat riwayat pesanan selesai'}
          </p>
        </Card>
      ) : filteredSessions.length === 0 ? (
        <Card className="border border-border">
          <p className="text-base font-medium text-foreground">
            Belum ada pesanan selesai pada tanggal ini.
          </p>
          <p className="text-sm text-muted-foreground">
            Pilih tanggal lain di atas untuk melihat riwayat pesanan masa lampau.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((session) => {
            const trimmedNote = session.note?.trim() ?? '';

            return (
              <Card
                key={session.orderDayId}
                className="border border-border bg-card shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-xl font-semibold text-primary">
                        {session.customerName}
                      </h2>
                      <Badge tone="pill" className="px-3 py-1 text-xs">
                        {session.mealSlot === 'LUNCH' ? 'Lunch' : 'Dinner'}
                      </Badge>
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
                              key={`${session.orderDayId}-done-item-${idx}`}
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

                  <span className="inline-flex self-start rounded-pill border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-900">
                    {formatOrderDayStatus(session.status)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
