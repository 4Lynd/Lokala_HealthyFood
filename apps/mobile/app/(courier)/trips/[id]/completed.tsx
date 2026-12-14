import React, { useMemo } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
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
import { summarizeTripStops } from '../../../../lib/stop-helpers';
import { theme } from '../../../../theme';

export default function TripCompletedScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();

  const deliveriesQuery = useQuery({
    queryKey: ['courier-deliveries'],
    queryFn: async () => {
      const client = getMobileApiClient();
      const { data, error, response } = await client.GET('/api/v1/courier/deliveries');
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memuat ringkasan trip'));
      }
      return data;
    },
  });

  const session = useMemo(() => {
    const sessions = deliveriesQuery.data?.sessions ?? [];
    return sessions.find((s) => s.trip?.id === tripId) ?? null;
  }, [deliveriesQuery.data, tripId]);

  const summary = useMemo(
    () => summarizeTripStops(session?.items ?? []),
    [session],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Trip Selesai"
        description={
          session ? `Sesi ${formatSlotLabel(session.slot)}` : 'Ringkasan pengantaran'
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Card>
          <CardHeader>
            <StatusBadge
              label="Selesai • Stop Terkunci"
              icon="checkmark-done-circle-outline"
              tone="success"
            />
            <CardTitle>Terima Kasih, Pengantaran Selesai</CardTitle>
            <CardDescription>
              Seluruh stop pada trip ini sudah final dan pelacakan lokasi telah
              dihentikan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>Terkirim</Text>
                <Text style={styles.statValue}>{summary.delivered}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>Gagal</Text>
                <Text style={styles.statValue}>{summary.failed}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>Total Box</Text>
                <Text style={styles.statValue}>{summary.totalBoxes}</Text>
              </View>
            </View>
          </CardContent>
        </Card>
      </ScrollView>

      <View style={styles.bottomBar}>
        <Button
          title="Kembali ke Daftar Sesi"
          fullWidth
          onPress={() => router.replace('/(courier)')}
        />
      </View>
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
  statsGrid: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  statBox: {
    flex: 1,
    borderRadius: theme.radii.input,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.muted,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  statLabel: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.caption,
    lineHeight: theme.typography.lineHeights.caption,
    color: theme.colors.mutedForeground,
  },
  statValue: {
    fontFamily: theme.fontFamilies.heading,
    fontSize: theme.typography.fontSizes.cardTitle,
    lineHeight: theme.typography.lineHeights.cardTitle,
    color: theme.colors.primary,
  },
  bottomBar: {
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
    borderTopWidth: theme.borders.thin,
    borderTopColor: theme.colors.border,
  },
});
