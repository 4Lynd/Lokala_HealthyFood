import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RouteOptionNameSchema } from '@lokala/shared';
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
import {
  computeMapRegion,
  decodePolyline,
  formatDistance,
  formatDuration,
  resolveOrderedStops,
} from '../../../../lib/route-helpers';
import { theme } from '../../../../theme';

const OPTION_DESCRIPTIONS: Record<string, string> = {
  A: 'Jarak terdekat terlebih dahulu',
  B: 'Optimasi rute dan lalu lintas',
  C: 'Sapuan sektor searah jarum jam',
  D: 'Terjauh dahulu, hindari tol & arteri',
};

export default function TripRoutesScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedOption, setSelectedOption] = useState<string>('A');
  const [selectError, setSelectError] = useState<string | null>(null);

  const routesQuery = useQuery({
    queryKey: ['trip-routes', tripId],
    enabled: Boolean(tripId),
    queryFn: async () => {
      if (!tripId) throw new Error('ID trip tidak valid');
      const client = getMobileApiClient();
      const { data, error, response } = await client.GET(
        '/api/v1/courier/trips/{id}/routes',
        { params: { path: { id: tripId } } },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memuat opsi rute'));
      }
      return data;
    },
  });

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

  const selectRouteMutation = useMutation({
    mutationFn: async (option: 'A' | 'B' | 'C' | 'D') => {
      if (!tripId) throw new Error('ID trip tidak valid');
      const client = getMobileApiClient();
      const { data, error, response } = await client.POST(
        '/api/v1/courier/trips/{id}/select-route',
        {
          params: { path: { id: tripId } },
          body: { option },
        },
      );
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memilih rute'));
      }
      return data;
    },
    onSuccess: async () => {
      setSelectError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['courier-deliveries'] }),
        queryClient.invalidateQueries({ queryKey: ['trip-routes', tripId] }),
      ]);
      if (tripId) {
        router.replace(`/(courier)/trips/${tripId}/stops`);
      }
    },
    onError: (err) => {
      setSelectError(err instanceof Error ? err.message : 'Gagal memilih rute');
    },
  });

  const allItems = useMemo(() => {
    const sessions = deliveriesQuery.data?.sessions ?? [];
    return sessions.flatMap((s) => s.items);
  }, [deliveriesQuery.data]);

  const routes = useMemo(() => routesQuery.data?.routes ?? [], [routesQuery.data]);
  const activeRoute = useMemo(() => {
    return routes.find((r) => r.option === selectedOption) ?? routes[0] ?? null;
  }, [routes, selectedOption]);

  const polylinePoints = useMemo(() => {
    return decodePolyline(activeRoute?.polyline);
  }, [activeRoute]);

  const orderedStops = useMemo(() => {
    if (!activeRoute) return [];
    return resolveOrderedStops(activeRoute.stopIds, allItems);
  }, [activeRoute, allItems]);

  const mapRegion = useMemo(() => {
    const markerPoints = orderedStops
      .map((s) => s.coordinate)
      .filter((c): c is { latitude: number; longitude: number } => c !== null);
    return computeMapRegion(
      polylinePoints.length > 0 ? polylinePoints : markerPoints,
    );
  }, [polylinePoints, orderedStops]);

  const isAlreadyStarted =
    routesQuery.data?.trip.status !== undefined &&
    routesQuery.data.trip.status !== 'SCHEDULED';

  const handleConfirmRoute = () => {
    const parsed = RouteOptionNameSchema.safeParse(activeRoute?.option ?? selectedOption);
    if (!parsed.success) {
      setSelectError('Opsi rute tidak valid');
      return;
    }
    setSelectError(null);
    selectRouteMutation.mutate(parsed.data);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Pilih Rute A–D"
        description="Bandingkan jarak, estimasi waktu, dan urutan stop di peta"
        rightAction={
          <Button
            title="Kembali"
            variant="outline"
            onPress={() => router.back()}
          />
        }
      />

      {routesQuery.isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.bodyText}>Memuat opsi rute...</Text>
        </View>
      ) : routesQuery.isError ? (
        <View style={styles.statePadding}>
          <Card>
            <CardHeader>
              <StatusBadge
                label="Gagal Memuat Rute"
                icon="alert-circle-outline"
                tone="error"
              />
              <CardTitle>Tidak Dapat Memuat Opsi Rute</CardTitle>
              <CardDescription>
                {routesQuery.error instanceof Error
                  ? routesQuery.error.message
                  : 'Terjadi kesalahan saat menghubungi server.'}
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button
                title="Coba Lagi"
                fullWidth
                onPress={() => void routesQuery.refetch()}
              />
            </CardFooter>
          </Card>
        </View>
      ) : routes.length === 0 ? (
        <View style={styles.statePadding}>
          <Card>
            <CardHeader>
              <StatusBadge
                label="Rute Kosong"
                icon="map-outline"
                tone="neutral"
              />
              <CardTitle>Belum Ada Opsi Rute</CardTitle>
              <CardDescription>
                Opsi rute belum tersedia untuk trip ini.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button
                title="Muat Ulang"
                variant="outline"
                fullWidth
                onPress={() => void routesQuery.refetch()}
              />
            </CardFooter>
          </Card>
        </View>
      ) : (
        <View style={styles.flex}>
          <View style={styles.mapContainer}>
            <MapView
              provider={PROVIDER_GOOGLE}
              style={styles.map}
              region={mapRegion}
            >
              {polylinePoints.length > 1 ? (
                <Polyline
                  coordinates={polylinePoints}
                  strokeColor={theme.colors.primary}
                  strokeWidth={4}
                />
              ) : null}
              {orderedStops.map((stop) =>
                stop.coordinate ? (
                  <Marker
                    key={stop.stopId}
                    coordinate={stop.coordinate}
                    title={`${stop.orderNumber}. ${stop.customerName}`}
                    pinColor={theme.colors.accent}
                  />
                ) : null,
              )}
            </MapView>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            {selectError ? (
              <View accessibilityRole="alert" style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{selectError}</Text>
              </View>
            ) : null}

            {routes.map((route) => {
              const isSelected = activeRoute?.option === route.option;
              const stopsForCard = resolveOrderedStops(route.stopIds, allItems);
              const stopNames = stopsForCard
                .map((s) => `${s.orderNumber}. ${s.customerName}`)
                .join(' → ');

              return (
                <Pressable
                  key={route.option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedOption(route.option)}
                >
                  <Card style={isSelected ? styles.selectedCard : undefined}>
                    <CardHeader>
                      <View style={styles.badgeRow}>
                        <StatusBadge
                          label={isSelected ? 'Ditampilkan di Peta' : `Opsi ${route.option}`}
                          icon={isSelected ? 'checkmark-circle-outline' : 'navigate-outline'}
                          tone={isSelected ? 'accent' : 'pill'}
                        />
                        {route.estimated ? (
                          <StatusBadge
                            label="Estimasi"
                            icon="information-circle-outline"
                            tone="warning"
                          />
                        ) : null}
                      </View>
                      <CardTitle>
                        Rute {route.option} • {formatDistance(route.totalDistanceMeters)} (
                        {formatDuration(route.totalDurationSeconds)})
                      </CardTitle>
                      <CardDescription>
                        {OPTION_DESCRIPTIONS[route.option] ?? 'Opsi rute pengantaran'}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Text style={styles.stopOrderText}>
                        Urutan: {stopNames || `${route.stopIds.length} stop`}
                      </Text>
                    </CardContent>
                  </Card>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.bottomBar}>
            {isAlreadyStarted && tripId ? (
              <Button
                title="Lihat Daftar Stop"
                fullWidth
                onPress={() => router.replace(`/(courier)/trips/${tripId}/stops`)}
              />
            ) : (
              <Button
                title={
                  selectRouteMutation.isPending
                    ? 'Memulai Perjalanan...'
                    : `Pilih Rute ${activeRoute?.option ?? selectedOption}`
                }
                fullWidth
                loading={selectRouteMutation.isPending}
                onPress={handleConfirmRoute}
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
  mapContainer: {
    height: 240,
    borderBottomWidth: theme.borders.thin,
    borderBottomColor: theme.colors.border,
  },
  map: {
    flex: 1,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  selectedCard: {
    borderWidth: theme.borders.button,
    borderColor: theme.colors.primary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  stopOrderText: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
  },
  bodyText: {
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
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
