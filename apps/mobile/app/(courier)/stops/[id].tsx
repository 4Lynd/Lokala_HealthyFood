import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StopPatchFieldsSchema } from '@lokala/shared';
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
  TextField,
} from '../../../components/ui';
import {
  extractApiErrorMessage,
  getMobileApiClient,
} from '../../../lib/api-client';
import {
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  getStopBadgeProps,
  submitStopStatusMultipart,
} from '../../../lib/stop-helpers';
import { theme } from '../../../theme';

export default function StopDetailScreen() {
  const params = useLocalSearchParams<{
    id?: string | string[];
    tripId?: string | string[];
  }>();
  const stopId = Array.isArray(params.id) ? params.id[0] : params.id;
  const tripId = Array.isArray(params.tripId) ? params.tripId[0] : params.tripId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [showFailedForm, setShowFailedForm] = useState(false);
  const [failedReason, setFailedReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const deliveriesQuery = useQuery({
    queryKey: ['courier-deliveries'],
    queryFn: async () => {
      const client = getMobileApiClient();
      const { data, error, response } = await client.GET('/api/v1/courier/deliveries');
      if (!response.ok || !data) {
        throw new Error(extractApiErrorMessage(error, 'Gagal memuat detail stop'));
      }
      return data;
    },
  });

  const matched = useMemo(() => {
    const sessions = deliveriesQuery.data?.sessions ?? [];
    for (const session of sessions) {
      if (tripId && session.trip?.id !== tripId) continue;
      const found = session.items.find((i) => i.stopId === stopId);
      if (found) {
        return { session, item: found };
      }
    }
    return null;
  }, [deliveriesQuery.data, stopId, tripId]);

  const item = matched?.item ?? null;
  const trip = matched?.session.trip ?? null;
  const isTripActive = trip?.status === 'IN_PROGRESS';
  const isReadOnly = !isTripActive || item?.stopStatus !== 'PENDING';
  const canShowPhone =
    (trip?.status === 'SCHEDULED' || trip?.status === 'IN_PROGRESS') &&
    Boolean(item?.customerPhone);

  const updateStopMutation = useMutation({
    mutationFn: async (input: {
      status: 'DELIVERED' | 'FAILED';
      reason?: string;
      uri?: string;
      mimeType?: string;
    }) => {
      if (!stopId) throw new Error('ID stop tidak valid');
      await submitStopStatusMultipart({
        stopId,
        status: input.status,
        reason: input.reason,
        photoUri: input.uri,
        photoMimeType: input.mimeType,
      });
    },
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['courier-deliveries'] });
      router.back();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Gagal memperbarui status stop',
      );
    },
  });

  const handleCaptureProofPhoto = async () => {
    setActionError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (permission.status !== 'granted') {
      setActionError(
        'Izin kamera diperlukan untuk mengambil foto bukti pengantaran.',
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    const asset = result.assets[0];
    setPhotoUri(asset.uri);
    setPhotoMimeType(asset.mimeType ?? 'image/jpeg');
    setShowFailedForm(false);
  };

  const handleSubmitDelivered = () => {
    if (!photoUri) {
      setActionError('Ambil foto bukti terlebih dahulu.');
      return;
    }
    setActionError(null);
    updateStopMutation.mutate({
      status: 'DELIVERED',
      uri: photoUri,
      mimeType: photoMimeType,
    });
  };

  const handleSubmitFailed = () => {
    const parsed = StopPatchFieldsSchema.safeParse({
      status: 'FAILED',
      reason: failedReason,
    });
    if (!parsed.success || !parsed.data.reason) {
      setActionError(
        parsed.success
          ? 'Alasan gagal wajib diisi.'
          : (parsed.error.issues[0]?.message ?? 'Alasan tidak valid'),
      );
      return;
    }
    setActionError(null);
    updateStopMutation.mutate({
      status: 'FAILED',
      reason: parsed.data.reason,
    });
  };

  const handleOpenMaps = async () => {
    if (!item?.address) return;
    const url = buildGoogleMapsDirectionsUrl(
      item.address.latitude,
      item.address.longitude,
    );
    await Linking.openURL(url);
  };

  const handleCallCustomer = async () => {
    if (!item?.customerPhone) return;
    await Linking.openURL(buildPhoneCallUrl(item.customerPhone));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Detail Stop"
        description={
          item?.stopOrder ? `Stop urutan ke-${item.stopOrder}` : 'Rincian pengantaran'
        }
        rightAction={
          <Button
            title="Kembali"
            variant="outline"
            onPress={() => router.back()}
          />
        }
      />

      {deliveriesQuery.isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.bodyText}>Memuat detail stop...</Text>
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
              <CardTitle>Tidak Dapat Memuat Detail</CardTitle>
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
      ) : !item ? (
        <View style={styles.statePadding}>
          <Card>
            <CardHeader>
              <StatusBadge
                label="Stop Tidak Ditemukan"
                icon="alert-circle-outline"
                tone="warning"
              />
              <CardTitle>Data Stop Tidak Tersedia</CardTitle>
            </CardHeader>
            <CardFooter>
              <Button
                title="Kembali"
                fullWidth
                onPress={() => router.back()}
              />
            </CardFooter>
          </Card>
        </View>
      ) : (
        <View style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {actionError ? (
              <View accessibilityRole="alert" style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{actionError}</Text>
              </View>
            ) : null}

            <Card>
              <CardHeader>
                <StatusBadge
                  label={getStopBadgeProps(item.stopStatus).label}
                  icon={getStopBadgeProps(item.stopStatus).icon}
                  tone={getStopBadgeProps(item.stopStatus).tone}
                />
                <CardTitle>{item.customerName ?? 'Pelanggan'}</CardTitle>
                <CardDescription>
                  Jumlah pesanan: {item.quantity} box
                </CardDescription>
              </CardHeader>
              <CardContent>
                {item.address ? (
                  <View style={styles.infoBlock}>
                    <Text style={styles.sectionLabel}>Alamat Pengantaran</Text>
                    <Text style={styles.bodyText}>
                      {item.address.label} — {item.address.street},{' '}
                      {item.address.city} {item.address.postalCode}
                    </Text>
                    {item.address.note ? (
                      <Text style={styles.mutedText}>
                        Patokan: {item.address.note}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {item.orderNote ? (
                  <View style={styles.infoBlock}>
                    <Text style={styles.sectionLabel}>Catatan Pesanan</Text>
                    <Text style={styles.noteText}>{item.orderNote}</Text>
                  </View>
                ) : null}

                {canShowPhone && item.customerPhone ? (
                  <View style={styles.infoBlock}>
                    <Text style={styles.sectionLabel}>Kontak Pelanggan</Text>
                    <Text style={styles.bodyText}>{item.customerPhone}</Text>
                    <Button
                      title="Hubungi Pelanggan"
                      variant="outline"
                      fullWidth
                      onPress={() => void handleCallCustomer()}
                    />
                  </View>
                ) : null}

                {item.address ? (
                  <Button
                    title="Buka di Google Maps"
                    variant="outline"
                    fullWidth
                    onPress={() => void handleOpenMaps()}
                  />
                ) : null}
              </CardContent>
            </Card>

            {item.stopStatus === 'DELIVERED' ? (
              <Card>
                <CardHeader>
                  <StatusBadge
                    label="Terkirim • Terkunci"
                    icon="checkmark-done-circle-outline"
                    tone="success"
                  />
                  <CardTitle>Pengantaran Selesai</CardTitle>
                  <CardDescription>
                    {item.hasProofPhoto
                      ? 'Foto bukti pengantaran telah tersimpan di server.'
                      : 'Status stop sudah final.'}
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : item.stopStatus === 'FAILED' ? (
              <Card>
                <CardHeader>
                  <StatusBadge
                    label="Gagal • Terkunci"
                    icon="close-circle-outline"
                    tone="error"
                  />
                  <CardTitle>Pengantaran Gagal</CardTitle>
                  <CardDescription>
                    Alasan: {item.failedReason ?? '-'}
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : null}

            {!isReadOnly && photoUri ? (
              <Card>
                <CardHeader>
                  <CardTitle>Pratinjau Foto Bukti</CardTitle>
                </CardHeader>
                <CardContent>
                  <Image
                    source={{ uri: photoUri }}
                    style={styles.previewImage}
                    resizeMode="cover"
                  />
                  <Button
                    title="Foto Ulang"
                    variant="outline"
                    fullWidth
                    onPress={() => void handleCaptureProofPhoto()}
                  />
                </CardContent>
              </Card>
            ) : null}

            {!isReadOnly && showFailedForm ? (
              <Card>
                <CardHeader>
                  <CardTitle>Alasan Pengantaran Gagal</CardTitle>
                  <CardDescription>
                    Alasan wajib diisi sebelum mengirim status gagal.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <TextField
                    label="Alasan Gagal"
                    placeholder="Contoh: Penerima tidak di tempat, sudah dihubungi"
                    multiline
                    value={failedReason}
                    onChangeText={setFailedReason}
                  />
                  <Button
                    title={
                      updateStopMutation.isPending
                        ? 'Mengirim...'
                        : 'Kirim Status Gagal'
                    }
                    variant="danger"
                    fullWidth
                    loading={updateStopMutation.isPending}
                    onPress={handleSubmitFailed}
                  />
                </CardContent>
              </Card>
            ) : null}
          </ScrollView>

          {!isReadOnly ? (
            <View style={styles.bottomBar}>
              {photoUri ? (
                <Button
                  title={
                    updateStopMutation.isPending
                      ? 'Mengunggah Bukti...'
                      : 'Kirim Bukti Terkirim'
                  }
                  fullWidth
                  loading={updateStopMutation.isPending}
                  onPress={handleSubmitDelivered}
                />
              ) : (
                <View style={styles.bottomActions}>
                  <Button
                    title="Foto & Tandai Terkirim"
                    fullWidth
                    onPress={() => void handleCaptureProofPhoto()}
                  />
                  <Button
                    title={showFailedForm ? 'Tutup Form Gagal' : 'Tandai Gagal'}
                    variant="outline"
                    fullWidth
                    onPress={() => setShowFailedForm((prev) => !prev)}
                  />
                </View>
              )}
            </View>
          ) : null}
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
  infoBlock: {
    gap: theme.spacing.xs,
    padding: theme.spacing.md,
    borderRadius: theme.radii.input,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  sectionLabel: {
    fontFamily: theme.fontFamilies.semibold,
    fontSize: theme.typography.fontSizes.caption,
    lineHeight: theme.typography.lineHeights.caption,
    color: theme.colors.mutedForeground,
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
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: theme.radii.slot,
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
  bottomActions: {
    gap: theme.spacing.sm,
  },
});
