import React, { useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CourierDeliverySession, MealSlot } from '@lokala/shared';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ScreenHeader,
  StatusBadge,
} from '../../components/ui';
import {
  extractApiErrorMessage,
  getMobileApiClient,
} from '../../lib/api-client';
import { useAuth } from '../../lib/auth-context';
import {
  formatSlotLabel,
  formatSlotWindow,
  getOrderDayBadgeProps,
  getSessionBadgeProps,
} from '../../lib/courier-deliveries';
import { theme } from '../../theme';

export default function CourierDeliveriesScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [startingSlot, setStartingSlot] = useState<MealSlot | null>(null);

  const deliveriesQuery = useQuery({
    queryKey: ['courier-deliveries'],
    queryFn: async () => {
      const client = getMobileApiClient();
      const { data, error, response } = await client.GET('/api/v1/courier/deliveries');
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memuat daftar pengantaran'));
      }
      return data;
    },
  });

  const startTripMutation = useMutation({
    mutationFn: async (input: { date: string; slot: MealSlot }) => {
      setStartingSlot(input.slot);
      const client = getMobileApiClient();
      const { data, error, response } = await client.POST('/api/v1/courier/trips', {
        body: input,
      });
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memulai trip'));
      }
      return data;
    },
    onSuccess: async (data) => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['courier-deliveries'] });
      router.push(`/(courier)/trips/${data.trip.id}/routes`);
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : 'Gagal memulai trip');
    },
    onSettled: () => {
      setStartingSlot(null);
    },
  });

  const handleOpenExistingTrip = (session: CourierDeliverySession) => {
    if (!session.trip) return;
    if (session.trip.status === 'SCHEDULED') {
      router.push(`/(courier)/trips/${session.trip.id}/routes`);
    } else {
      router.push(`/(courier)/trips/${session.trip.id}/stops`);
    }
  };

  const sessions = deliveriesQuery.data?.sessions ?? [];
  const hasAnyStops = sessions.some((s) => s.totalStops > 0);
  const dateLabel = deliveriesQuery.data?.date ?? 'Hari Ini';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Pengantaran Hari Ini"
        description={`${user?.name ?? user?.email ?? 'Kurir'} • ${dateLabel}`}
        rightAction={
          <Button
            title="Keluar"
            variant="outline"
            onPress={() => void logout()}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={deliveriesQuery.isRefetching}
            onRefresh={() => void deliveriesQuery.refetch()}
            colors={[theme.colors.primary]}
          />
        }
      >
        {actionError ? (
          <View accessibilityRole="alert" style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{actionError}</Text>
          </View>
        ) : null}

        {deliveriesQuery.isLoading ? (
          <Card>
            <CardContent style={styles.centerBox}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.bodyText}>Memuat jadwal pengantaran...</Text>
            </CardContent>
          </Card>
        ) : deliveriesQuery.isError ? (
          <Card>
            <CardHeader>
              <StatusBadge
                label="Gagal Memuat"
                icon="alert-circle-outline"
                tone="error"
              />
              <CardTitle>Tidak Dapat Mengambil Data</CardTitle>
              <CardDescription>
                {deliveriesQuery.error instanceof Error
                  ? deliveriesQuery.error.message
                  : 'Terjadi kesalahan saat menghubungi server.'}
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button
                title="Coba Lagi"
                fullWidth
                onPress={() => void deliveriesQuery.refetch()}
              />
            </CardFooter>
          </Card>
        ) : !hasAnyStops ? (
          <Card>
            <CardHeader>
              <StatusBadge
                label="Kosong"
                icon="calendar-outline"
                tone="neutral"
              />
              <CardTitle>Belum Ada Pengantaran Hari Ini</CardTitle>
              <CardDescription>
                Tidak ada tugas pengantaran yang ditugaskan kepada Anda untuk
                tanggal {dateLabel}. Tarik ke bawah untuk memuat ulang.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button
                title="Muat Ulang"
                variant="outline"
                fullWidth
                onPress={() => void deliveriesQuery.refetch()}
              />
            </CardFooter>
          </Card>
        ) : (
          sessions.map((session) => {
            const sessionBadge = getSessionBadgeProps(session);
            const isStartingThis =
              startTripMutation.isPending && startingSlot === session.slot;

            return (
              <Card key={session.slot}>
                <CardHeader>
                  <StatusBadge
                    label={sessionBadge.label}
                    icon={sessionBadge.icon}
                    tone={sessionBadge.tone}
                  />
                  <CardTitle>{formatSlotLabel(session.slot)}</CardTitle>
                  <CardDescription>
                    Jendela antar: {formatSlotWindow(session.window)}
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <View style={styles.summaryRow}>
                    <View style={styles.summaryBox}>
                      <Text style={styles.summaryLabel}>Jumlah Stop</Text>
                      <Text style={styles.summaryValue}>{session.totalStops}</Text>
                    </View>
                    <View style={styles.summaryBox}>
                      <Text style={styles.summaryLabel}>Total Box</Text>
                      <Text style={styles.summaryValue}>{session.totalBoxes}</Text>
                    </View>
                  </View>

                  {session.items.length === 0 ? (
                    <Text style={styles.mutedText}>
                      Tidak ada pengantaran pada sesi ini.
                    </Text>
                  ) : (
                    <View style={styles.itemList}>
                      {session.items.map((item, idx) => {
                        const itemBadge = getOrderDayBadgeProps(item.status);
                        return (
                          <View key={item.orderDayId} style={styles.itemCard}>
                            <View style={styles.itemTopRow}>
                              <Text style={styles.itemTitle}>
                                {idx + 1}. {item.customerName ?? 'Pelanggan'}
                              </Text>
                              <StatusBadge
                                label={itemBadge.label}
                                icon={itemBadge.icon}
                                tone={itemBadge.tone}
                              />
                            </View>
                            <Text style={styles.bodyText}>
                              {item.address
                                ? `${item.address.street}, ${item.address.city}`
                                : 'Alamat default belum tersedia'}
                            </Text>
                            <Text style={styles.mutedText}>
                              Jumlah: {item.quantity} box
                            </Text>
                            {item.orderNote ? (
                              <Text style={styles.noteText}>
                                Catatan: {item.orderNote}
                              </Text>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </CardContent>

                {session.trip ? (
                  <CardFooter>
                    <Button
                      title={
                        session.trip.status === 'SCHEDULED'
                          ? 'Pilih Rute A–D'
                          : session.trip.status === 'IN_PROGRESS'
                            ? 'Lanjutkan Trip'
                            : 'Lihat Rincian Trip'
                      }
                      fullWidth
                      onPress={() => handleOpenExistingTrip(session)}
                    />
                  </CardFooter>
                ) : session.totalStops > 0 ? (
                  <CardFooter>
                    <Button
                      title={isStartingThis ? 'Memulai Trip...' : 'Mulai Trip'}
                      fullWidth
                      disabled={!session.canStartTrip || startTripMutation.isPending}
                      loading={isStartingThis}
                      onPress={() => {
                        if (!deliveriesQuery.data) return;
                        setActionError(null);
                        startTripMutation.mutate({
                          date: deliveriesQuery.data.date,
                          slot: session.slot,
                        });
                      }}
                    />
                  </CardFooter>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: theme.spacing.xl,
  },
  errorBanner: {
    borderRadius: theme.radii.alert,
    borderWidth: theme.borders.thin,
    borderColor: theme.statusColors.error.border,
    backgroundColor: theme.statusColors.error.background,
    padding: theme.spacing.md,
  },
  errorBannerText: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.statusColors.error.foreground,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  summaryBox: {
    flex: 1,
    borderRadius: theme.radii.input,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.muted,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  summaryLabel: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.caption,
    lineHeight: theme.typography.lineHeights.caption,
    color: theme.colors.mutedForeground,
  },
  summaryValue: {
    fontFamily: theme.fontFamilies.heading,
    fontSize: theme.typography.fontSizes.cardTitle,
    lineHeight: theme.typography.lineHeights.cardTitle,
    color: theme.colors.primary,
  },
  itemList: {
    gap: theme.spacing.md,
  },
  itemCard: {
    borderRadius: theme.radii.input,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  itemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  itemTitle: {
    fontFamily: theme.fontFamilies.semibold,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
    flexShrink: 1,
  },
  bodyText: {
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
  },
  mutedText: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.mutedForeground,
  },
  noteText: {
    fontFamily: theme.fontFamilies.semibold,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.primary,
  },
});
