import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
} from '../../../../components/ui';
import {
  extractApiErrorMessage,
  getMobileApiClient,
} from '../../../../lib/api-client';
import { formatSlotLabel } from '../../../../lib/courier-deliveries';
import {
  canCompleteTrip,
  getStopBadgeProps,
  summarizeTripStops,
} from '../../../../lib/stop-helpers';
import { theme } from '../../../../theme';

export default function TripStopsScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [locationStatus, setLocationStatus] = useState<
    'inactive' | 'active' | 'denied'
  >('inactive');
  const [completeError, setCompleteError] = useState<string | null>(null);

  const deliveriesQuery = useQuery({
    queryKey: ['courier-deliveries'],
    queryFn: async () => {
      const client = getMobileApiClient();
      const { data, error, response } = await client.GET('/api/v1/courier/deliveries');
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memuat daftar stop'));
      }
      return data;
    },
  });

  const session = useMemo(() => {
    const sessions = deliveriesQuery.data?.sessions ?? [];
    return sessions.find((s) => s.trip?.id === tripId) ?? null;
  }, [deliveriesQuery.data, tripId]);

  const tripStatus = session?.trip?.status;
  const items = useMemo(() => session?.items ?? [], [session]);
  const summary = useMemo(() => summarizeTripStops(items), [items]);
  const isCompleted = tripStatus === 'COMPLETED';
  const isActiveTrip = tripStatus === 'IN_PROGRESS';

  // Izin lokasi hanya diminta saat trip aktif (IN_PROGRESS) dan hanya saat aplikasi terbuka (foreground).
  useEffect(() => {
    if (!isActiveTrip) {
      setLocationStatus('inactive');
      return;
    }

    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    async function startForegroundLocation() {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setLocationStatus('denied');
        return;
      }
      setLocationStatus('active');
      subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 15_000,
          distanceInterval: 25,
        },
        () => {
          // Pembaruan lokasi foreground aktif selama trip berjalan.
        },
      );
      if (cancelled) {
        subscription.remove();
        subscription = null;
      }
    }

    void startForegroundLocation();

    return () => {
      cancelled = true;
      if (subscription) {
        subscription.remove();
      }
      setLocationStatus('inactive');
    };
  }, [isActiveTrip]);

  const completeMutation = useMutation({
    mutationFn: async () => {
      if (!tripId) throw new Error('ID trip tidak valid');
      const client = getMobileApiClient();
      const { data, error, response } = await client.POST(
        '/api/v1/courier/trips/{id}/complete',
        { params: { path: { id: tripId } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal menyelesaikan trip'));
      }
      return data;
    },
    onSuccess: async () => {
      setCompleteError(null);
      await queryClient.invalidateQueries({ queryKey: ['courier-deliveries'] });
      if (tripId) {
        router.replace(`/(courier)/trips/${tripId}/completed`);
      }
    },
    onError: (err) => {
      setCompleteError(
        err instanceof Error ? err.message : 'Gagal menyelesaikan trip',
      );
    },
  });

  const readyToComplete = canCompleteTrip(tripStatus, items);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Daftar Stop"
        description={
          session
            ? `${formatSlotLabel(session.slot)} • ${summary.delivered + summary.failed}/${summary.total} selesai`
            : 'Urutan pengantaran'
        }
        rightAction={
          <Button
            title="Beranda"
            variant="outline"
            onPress={() => router.replace('/(courier)')}
          />
        }
      />

      {deliveriesQuery.isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.bodyText}>Memuat daftar stop...</Text>
        </View>
      ) : deliveriesQuery.isError ? (
        <View style={styles.statePadding}>
          <Card>
            <CardHeader>
              <StatusBadge
                label="Gagal Memuat"
                icon="alert-circle-outline"
                tone="error"
              />
              <CardTitle>Tidak Dapat Memuat Daftar Stop</CardTitle>
              <CardDescription>
                {deliveriesQuery.error instanceof Error
                  ? deliveriesQuery.error.message
                  : 'Terjadi kesalahan pada server.'}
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
        </View>
      ) : !session ? (
        <View style={styles.statePadding}>
          <Card>
            <CardHeader>
              <StatusBadge
                label="Tidak Ditemukan"
                icon="alert-circle-outline"
                tone="warning"
              />
              <CardTitle>Trip Tidak Ditemukan</CardTitle>
              <CardDescription>
                Data trip tidak tersedia untuk hari ini.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button
                title="Kembali ke Daftar Sesi"
                fullWidth
                onPress={() => router.replace('/(courier)')}
              />
            </CardFooter>
          </Card>
        </View>
      ) : (
        <View style={styles.flex}>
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
            {isActiveTrip ? (
              <Card>
                <CardContent>
                  <StatusBadge
                    label={
                      locationStatus === 'active'
                        ? 'Lokasi Aktif (Hanya Saat Aplikasi Terbuka)'
                        : locationStatus === 'denied'
                          ? 'Izin Lokasi Ditolak'
                          : 'Menyiapkan Lokasi...'
                    }
                    icon={
                      locationStatus === 'active'
                        ? 'location-outline'
                        : 'alert-circle-outline'
                    }
                    tone={locationStatus === 'active' ? 'success' : 'warning'}
                  />
                  <Text style={styles.mutedText}>
                    Lokasi hanya dipantau selama trip aktif dan aplikasi terbuka
                    (tanpa pelacakan latar belakang).
                  </Text>
                </CardContent>
              </Card>
            ) : null}

            {isCompleted ? (
              <Card>
                <CardHeader>
                  <StatusBadge
                    label="Trip Selesai • Terkunci"
                    icon="lock-closed-outline"
                    tone="success"
                  />
                  <CardTitle>Pengantaran Telah Selesai</CardTitle>
                  <CardDescription>
                    Seluruh stop bersifat baca-saja dan tidak dapat diubah lagi.
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : null}

            {completeError ? (
              <View accessibilityRole="alert" style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{completeError}</Text>
              </View>
            ) : null}

            {items.map((item, idx) => {
              const badge = getStopBadgeProps(item.stopStatus);
              const orderLabel = item.stopOrder ?? idx + 1;
              return (
                <Pressable
                  key={item.orderDayId}
                  accessibilityRole="button"
                  onPress={() => {
                    if (!item.stopId || !tripId) return;
                    router.push(
                      `/(courier)/stops/${item.stopId}?tripId=${encodeURIComponent(tripId)}`,
                    );
                  }}
                >
                  <Card>
                    <CardHeader>
                      <StatusBadge
                        label={badge.label}
                        icon={badge.icon}
                        tone={badge.tone}
                      />
                      <CardTitle>
                        Stop {orderLabel} • {item.customerName ?? 'Pelanggan'}
                      </CardTitle>
                      <CardDescription>
                        {item.address
                          ? `${item.address.street}, ${item.address.city}`
                          : 'Alamat belum tersedia'}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Text style={styles.bodyText}>
                        Jumlah: {item.quantity} box
                      </Text>
                      {item.address?.note ? (
                        <Text style={styles.mutedText}>
                          Patokan: {item.address.note}
                        </Text>
                      ) : null}
                      {item.orderNote ? (
                        <Text style={styles.noteText}>
                          Catatan pesanan: {item.orderNote}
                        </Text>
                      ) : null}
                    </CardContent>
                    <CardFooter>
                      <Button
                        title={
                          isCompleted || item.stopStatus !== 'PENDING'
                            ? 'Lihat Detail'
                            : 'Proses Pengantaran'
                        }
                        variant={
                          item.stopStatus === 'PENDING' && !isCompleted
                            ? 'default'
                            : 'outline'
                        }
                        fullWidth
                        onPress={() => {
                          if (!item.stopId || !tripId) return;
                          router.push(
                            `/(courier)/stops/${item.stopId}?tripId=${encodeURIComponent(tripId)}`,
                          );
                        }}
                      />
                    </CardFooter>
                  </Card>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.bottomBar}>
            {isCompleted && tripId ? (
              <Button
                title="Lihat Ringkasan Trip"
                fullWidth
                onPress={() => router.replace(`/(courier)/trips/${tripId}/completed`)}
              />
            ) : (
              <Button
                title={
                  completeMutation.isPending
                    ? 'Menyelesaikan Trip...'
                    : readyToComplete
                      ? 'Selesaikan Trip'
                      : `Selesaikan Semua Stop (${summary.pending} Menunggu)`
                }
                fullWidth
                disabled={!readyToComplete || completeMutation.isPending}
                loading={completeMutation.isPending}
                onPress={() => {
                  setCompleteError(null);
                  completeMutation.mutate();
                }}
              />
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  statePadding: {
    padding: theme.spacing.lg,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  bodyText: {
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
  },
  mutedText: {
    fontFamily: theme.fontFamilies.regular,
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
  bottomBar: {
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
    borderTopWidth: theme.borders.thin,
    borderTopColor: theme.colors.border,
  },
});
