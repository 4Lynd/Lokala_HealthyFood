'use client';

import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  CANCELLATION_WINDOW_HOURS_DEFAULT,
  CANCELLATION_WINDOW_HOURS_KEY,
  CourierCapacitySettingSchema,
  DEFAULT_COURIER_CAPACITY_DEFAULT,
  DEFAULT_COURIER_CAPACITY_KEY,
  DELIVERY_FEE_PER_KM_KEY,
  DELIVERY_SETTING_DEFAULTS,
  DEPOT_SETTING_KEY,
  DepotSettingSchema,
  FREE_DELIVERY_RADIUS_KM_KEY,
  MAX_DELIVERY_RADIUS_KM_KEY,
  MEAL_SLOT_WINDOWS_DEFAULT,
  MEAL_SLOT_WINDOWS_KEY,
  MealSlotWindowsSchema,
  ORDER_CUTOFF_HOURS_DEFAULT,
  ORDER_CUTOFF_HOURS_KEY,
  PAYMENT_BANK_ACCOUNT_KEY,
  PaymentBankAccountSettingSchema,
  ZONE_SECTOR_COUNT_DEFAULT,
  ZONE_SECTOR_COUNT_KEY,
  type AdminDeliveryQuoteResponse,
  type DepotSetting,
} from '@lokala/shared';
import {
  buildGoogleMapsExternalUrl,
  GoogleMapPicker,
  parseGoogleMapsCoordinates,
  SURAKARTA_DEFAULT_COORDS,
  type Coordinates,
} from '@/components/google-map-picker';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { extractApiError, formatDeliveryFee, formatRupiah } from '@/lib/format';

const DeliveryFormSchema = z.object({
  freeRadiusKm: z
    .number({ invalid_type_error: 'Radius gratis harus berupa angka' })
    .int({ message: 'Radius gratis harus bilangan bulat (km)' })
    .min(0, { message: 'Radius gratis tidak boleh negatif' })
    .max(500, { message: 'Radius gratis maksimal 500 km' }),
  feePerKm: z
    .number({ invalid_type_error: 'Tarif per km harus berupa angka' })
    .int({ message: 'Tarif per km harus bilangan bulat rupiah' })
    .min(0, { message: 'Tarif per km tidak boleh negatif' })
    .max(1_000_000, { message: 'Tarif per km maksimal Rp1.000.000' }),
  maxRadiusText: z
    .string()
    .trim()
    .regex(/^\d*$/, { message: 'Isi angka bulat km atau kosongkan untuk tanpa batas' }),
});

type DeliveryFormValues = z.infer<typeof DeliveryFormSchema>;

const ScheduleAndRoutingFormSchema = z.object({
  windows: MealSlotWindowsSchema,
  orderCutoffHours: z
    .number({ invalid_type_error: 'Jam cut-off harus berupa angka' })
    .int({ message: 'Jam cut-off harus bilangan bulat' })
    .min(0, { message: 'Jam cut-off minimal 0 jam' })
    .max(168, { message: 'Jam cut-off maksimal 168 jam' }),
  cancellationWindowHours: z
    .number({ invalid_type_error: 'Batas pembatalan harus berupa angka' })
    .int({ message: 'Batas pembatalan harus bilangan bulat' })
    .min(0, { message: 'Batas pembatalan minimal 0 jam' })
    .max(168, { message: 'Batas pembatalan maksimal 168 jam' }),
  defaultCourierCapacity: CourierCapacitySettingSchema,
  zoneSectorCount: z.enum(['4', '8'], {
    errorMap: () => ({ message: 'Pilih 4 atau 8 sektor zona' }),
  }),
});

type ScheduleAndRoutingFormValues = z.infer<typeof ScheduleAndRoutingFormSchema>;

const BankAccountFormSchema = z.object({
  bankName: z
    .string()
    .trim()
    .min(1, { message: 'Nama bank wajib diisi' })
    .max(100, { message: 'Nama bank maksimal 100 karakter' }),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{5,30}$/, {
      message: 'Nomor rekening harus berupa 5 sampai 30 digit angka',
    }),
  accountHolderName: z
    .string()
    .trim()
    .min(1, { message: 'Nama pemilik rekening wajib diisi' })
    .max(150, { message: 'Nama pemilik rekening maksimal 150 karakter' }),
});

type BankAccountFormValues = z.infer<typeof BankAccountFormSchema>;

function readDepotFromMap(map: Record<string, unknown>): DepotSetting {
  const raw = map[DEPOT_SETTING_KEY];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const name = 'name' in raw && typeof raw.name === 'string' ? raw.name : '';
    const address = 'address' in raw && typeof raw.address === 'string' ? raw.address : '';
    const lat =
      'latitude' in raw && typeof raw.latitude === 'number' && Number.isFinite(raw.latitude)
        ? raw.latitude
        : SURAKARTA_DEFAULT_COORDS.latitude;
    const lng =
      'longitude' in raw && typeof raw.longitude === 'number' && Number.isFinite(raw.longitude)
        ? raw.longitude
        : SURAKARTA_DEFAULT_COORDS.longitude;
    return {
      name: name || 'Dapur Lokala Surakarta',
      address: address || 'Surakarta',
      latitude: lat,
      longitude: lng,
    };
  }
  return {
    name: 'Dapur Lokala Surakarta',
    address: 'Jl. Slamet Riyadi, Surakarta',
    latitude: SURAKARTA_DEFAULT_COORDS.latitude,
    longitude: SURAKARTA_DEFAULT_COORDS.longitude,
  };
}

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();

  const [depotPin, setDepotPin] = useState<Coordinates>(SURAKARTA_DEFAULT_COORDS);
  const [depotNotice, setDepotNotice] = useState<string | null>(null);
  const [depotError, setDepotError] = useState<string | null>(null);

  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [bankError, setBankError] = useState<string | null>(null);

  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // State simulasi jarak & ongkir ke server
  const [quoteMode, setQuoteMode] = useState<'coordinates' | 'address'>('coordinates');
  const [quoteLatText, setQuoteLatText] = useState('-7.555000');
  const [quoteLngText, setQuoteLngText] = useState('110.945000');
  const [quotePasteInput, setQuotePasteInput] = useState('');
  const [quoteAddressText, setQuoteAddressText] = useState('Kartasura, Sukoharjo');
  const [quoteResult, setQuoteResult] = useState<AdminDeliveryQuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/settings');
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat pengaturan sistem').message);
      }
      return res.data;
    },
  });

  const depotForm = useForm<DepotSetting>({
    resolver: zodResolver(DepotSettingSchema),
    defaultValues: {
      name: 'Dapur Lokala Surakarta',
      address: 'Jl. Slamet Riyadi, Surakarta',
      latitude: SURAKARTA_DEFAULT_COORDS.latitude,
      longitude: SURAKARTA_DEFAULT_COORDS.longitude,
    },
  });

  const deliveryForm = useForm<DeliveryFormValues>({
    resolver: zodResolver(DeliveryFormSchema),
    defaultValues: {
      freeRadiusKm: DELIVERY_SETTING_DEFAULTS.freeRadiusKm,
      feePerKm: DELIVERY_SETTING_DEFAULTS.feePerKm,
      maxRadiusText: '',
    },
  });

  const scheduleForm = useForm<ScheduleAndRoutingFormValues>({
    resolver: zodResolver(ScheduleAndRoutingFormSchema),
    defaultValues: {
      windows: MEAL_SLOT_WINDOWS_DEFAULT,
      orderCutoffHours: ORDER_CUTOFF_HOURS_DEFAULT,
      cancellationWindowHours: CANCELLATION_WINDOW_HOURS_DEFAULT,
      defaultCourierCapacity: DEFAULT_COURIER_CAPACITY_DEFAULT,
      zoneSectorCount: String(ZONE_SECTOR_COUNT_DEFAULT) === '8' ? '8' : '4',
    },
  });

  const bankForm = useForm<BankAccountFormValues>({
    resolver: zodResolver(BankAccountFormSchema),
    defaultValues: {
      bankName: 'BCA',
      accountNumber: '7850861531',
      accountHolderName: 'INTAN AYU SAFITRI',
    },
  });

  useEffect(() => {
    const map = settingsQuery.data;
    if (!map) return;

    const depot = readDepotFromMap(map);
    setDepotPin({ latitude: depot.latitude, longitude: depot.longitude });
    depotForm.reset(depot);

    const freeKm =
      typeof map[FREE_DELIVERY_RADIUS_KM_KEY] === 'number'
        ? map[FREE_DELIVERY_RADIUS_KM_KEY]
        : DELIVERY_SETTING_DEFAULTS.freeRadiusKm;
    const feeKm =
      typeof map[DELIVERY_FEE_PER_KM_KEY] === 'number'
        ? map[DELIVERY_FEE_PER_KM_KEY]
        : DELIVERY_SETTING_DEFAULTS.feePerKm;
    const maxKm = map[MAX_DELIVERY_RADIUS_KM_KEY];
    deliveryForm.reset({
      freeRadiusKm: freeKm,
      feePerKm: feeKm,
      maxRadiusText: typeof maxKm === 'number' ? String(maxKm) : '',
    });

    const parsedWindows = MealSlotWindowsSchema.safeParse(map[MEAL_SLOT_WINDOWS_KEY]);
    const cutoff =
      typeof map[ORDER_CUTOFF_HOURS_KEY] === 'number'
        ? map[ORDER_CUTOFF_HOURS_KEY]
        : ORDER_CUTOFF_HOURS_DEFAULT;
    const cancelWindow =
      typeof map[CANCELLATION_WINDOW_HOURS_KEY] === 'number'
        ? map[CANCELLATION_WINDOW_HOURS_KEY]
        : CANCELLATION_WINDOW_HOURS_DEFAULT;
    const capacity =
      typeof map[DEFAULT_COURIER_CAPACITY_KEY] === 'number'
        ? map[DEFAULT_COURIER_CAPACITY_KEY]
        : DEFAULT_COURIER_CAPACITY_DEFAULT;
    const sector = map[ZONE_SECTOR_COUNT_KEY] === 8 ? '8' : '4';

    scheduleForm.reset({
      windows: parsedWindows.success ? parsedWindows.data : MEAL_SLOT_WINDOWS_DEFAULT,
      orderCutoffHours: cutoff,
      cancellationWindowHours: cancelWindow,
      defaultCourierCapacity: capacity,
      zoneSectorCount: sector,
    });

    const parsedBank = PaymentBankAccountSettingSchema.safeParse(map[PAYMENT_BANK_ACCOUNT_KEY]);
    if (parsedBank.success && parsedBank.data) {
      bankForm.reset(parsedBank.data);
    }
  }, [settingsQuery.data, depotForm, deliveryForm, scheduleForm, bankForm]);

  const invalidateAdminSettings = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
    ]);
  };

  const handleDepotPinChange = (next: Coordinates) => {
    setDepotPin(next);
    depotForm.setValue('latitude', next.latitude, { shouldDirty: true, shouldValidate: true });
    depotForm.setValue('longitude', next.longitude, { shouldDirty: true, shouldValidate: true });
  };

  const saveDepotMutation = useMutation({
    mutationFn: async (values: DepotSetting) => {
      const payload: DepotSetting = {
        ...values,
        latitude: depotPin.latitude,
        longitude: depotPin.longitude,
      };
      const res = await apiClient.PATCH('/api/v1/admin/settings', {
        body: { [DEPOT_SETTING_KEY]: payload },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menyimpan lokasi dapur').message);
      }
      return payload;
    },
    onSuccess: async () => {
      setDepotError(null);
      setDepotNotice(
        'Lokasi titik dapur berhasil disimpan. Perhitungan jarak dan ongkir pesanan baru akan memakai koordinat ini.',
      );
      await invalidateAdminSettings();
    },
    onError: (err) => {
      setDepotNotice(null);
      setDepotError(err instanceof Error ? err.message : 'Gagal menyimpan lokasi dapur');
    },
  });

  const saveDeliveryMutation = useMutation({
    mutationFn: async (values: DeliveryFormValues) => {
      const trimmedMax = values.maxRadiusText.trim();
      const maxRadiusKm = trimmedMax === '' ? null : Number(trimmedMax);
      if (maxRadiusKm !== null && maxRadiusKm < values.freeRadiusKm) {
        throw new Error(
          'Radius maksimal pengantaran tidak boleh lebih kecil daripada radius gratis ongkir',
        );
      }
      const res = await apiClient.PATCH('/api/v1/admin/settings', {
        body: {
          [FREE_DELIVERY_RADIUS_KM_KEY]: values.freeRadiusKm,
          [DELIVERY_FEE_PER_KM_KEY]: values.feePerKm,
          [MAX_DELIVERY_RADIUS_KM_KEY]: maxRadiusKm,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menyimpan pengaturan ongkir').message);
      }
      return res.data;
    },
    onSuccess: async () => {
      setDeliveryError(null);
      setDeliveryNotice('Pengaturan radius gratis, tarif ongkir per km, dan batas jangkauan tersimpan.');
      await invalidateAdminSettings();
    },
    onError: (err) => {
      setDeliveryNotice(null);
      setDeliveryError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan ongkir');
    },
  });

  const saveBankMutation = useMutation({
    mutationFn: async (values: BankAccountFormValues) => {
      const res = await apiClient.PATCH('/api/v1/admin/settings', {
        body: {
          [PAYMENT_BANK_ACCOUNT_KEY]: values,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menyimpan rekening bank tujuan').message);
      }
      return res.data;
    },
    onSuccess: async () => {
      setBankError(null);
      setBankNotice('Rekening bank utama tujuan transfer berhasil disimpan.');
      await invalidateAdminSettings();
    },
    onError: (err) => {
      setBankNotice(null);
      setBankError(err instanceof Error ? err.message : 'Gagal menyimpan rekening bank tujuan');
    },
  });

  const saveScheduleMutation = useMutation({
    mutationFn: async (values: ScheduleAndRoutingFormValues) => {
      const res = await apiClient.PATCH('/api/v1/admin/settings', {
        body: {
          [MEAL_SLOT_WINDOWS_KEY]: values.windows,
          [ORDER_CUTOFF_HOURS_KEY]: values.orderCutoffHours,
          [CANCELLATION_WINDOW_HOURS_KEY]: values.cancellationWindowHours,
          [DEFAULT_COURIER_CAPACITY_KEY]: values.defaultCourierCapacity,
          [ZONE_SECTOR_COUNT_KEY]: values.zoneSectorCount === '8' ? 8 : 4,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menyimpan jadwal operasional').message);
      }
      return res.data;
    },
    onSuccess: async () => {
      setScheduleError(null);
      setScheduleNotice('Jadwal operasional 2 sesi, batas waktu, kapasitas kurir, dan sektor zona tersimpan.');
      await invalidateAdminSettings();
    },
    onError: (err) => {
      setScheduleNotice(null);
      setScheduleError(err instanceof Error ? err.message : 'Gagal menyimpan jadwal operasional');
    },
  });

  const quoteMutation = useMutation({
    mutationFn: async () => {
      if (quoteMode === 'coordinates') {
        const lat = Number(quoteLatText);
        const lng = Number(quoteLngText);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          throw new Error('Isi angka latitude dan longitude yang valid terlebih dahulu');
        }
        const res = await apiClient.POST('/api/v1/admin/settings/delivery-quote', {
          body: { latitude: lat, longitude: lng },
        });
        if (!res.data) {
          throw new Error(extractApiError(res.error, 'Gagal menjalankan simulasi jarak').message);
        }
        return res.data;
      }

      const trimmedAddress = quoteAddressText.trim();
      if (!trimmedAddress) {
        throw new Error('Isi alamat simulasi terlebih dahulu');
      }
      const res = await apiClient.POST('/api/v1/admin/settings/delivery-quote', {
        body: { address: trimmedAddress },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menjalankan simulasi alamat').message);
      }
      return res.data;
    },
    onSuccess: (result) => {
      setQuoteError(null);
      setQuoteResult(result);
    },
    onError: (err) => {
      setQuoteResult(null);
      setQuoteError(err instanceof Error ? err.message : 'Gagal menjalankan simulasi jarak');
    },
  });

  const handleApplyQuotePaste = () => {
    const parsed = parseGoogleMapsCoordinates(quotePasteInput);
    if (!parsed) {
      setQuoteError(
        'Format link/koordinat tidak dikenali. Tempel format "-7.555, 110.945" atau link Google Maps yang memuat @lat,lng.',
      );
      return;
    }
    setQuoteError(null);
    setQuoteLatText(parsed.latitude.toFixed(6));
    setQuoteLngText(parsed.longitude.toFixed(6));
    setQuotePasteInput('');
  };

  const watchedDepotAddress = depotForm.watch('address') ?? '';
  const depotExternalUrl = buildGoogleMapsExternalUrl(depotPin);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Lokasi Dapur, Ongkir & Jadwal Operasional"
        description="Sistem menghitung jarak lurus otomatis dari titik dapur ke titik pin alamat pelanggan saat pemesanan dibuat, lalu membekukan ongkir per sesi agar pesanan lama tidak berubah ketika tarif diperbarui."
      />

      {settingsQuery.isLoading && (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat pengaturan aktif dari server...</p>
        </Card>
      )}

      {settingsQuery.isError && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
        >
          {settingsQuery.error instanceof Error
            ? settingsQuery.error.message
            : 'Gagal memuat pengaturan sistem'}
        </div>
      )}

      {/* 1. Lokasi Dapur (Depot) */}
      <Card className="border border-border">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <Badge tone="pill">1 · Titik Lokasi Dapur (Depot)</Badge>
            <CardTitle className="pt-1 text-2xl text-primary sm:text-[28px]">
              Titik Acuan Jarak Otomatis &amp; Zona Kurir
            </CardTitle>
            <CardDescription className="text-sm sm:text-base">
              Pilih titik dapur utama di Surakarta lewat peta Google Maps di bawah. Semua jarak
              alamat pelanggan dan pengelompokan sektor mata angin dihitung otomatis dari koordinat
              ini.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleDepotPinChange(SURAKARTA_DEFAULT_COORDS)}
            >
              Pusatkan ke Surakarta
            </Button>
            <a
              href={depotExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-primary px-4 text-sm font-semibold text-primary no-underline hover:bg-pill/60"
            >
              Lihat Dapur di Google Maps
            </a>
          </div>
        </div>

        {depotNotice && (
          <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
            {depotNotice}
          </div>
        )}
        {depotError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
          >
            {depotError}
          </div>
        )}

        <form
          onSubmit={depotForm.handleSubmit((values) => saveDepotMutation.mutate(values))}
          className="space-y-5 pt-2"
          noValidate
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="depot-name" className="block text-sm font-semibold text-foreground">
                Nama Dapur
              </label>
              <input
                id="depot-name"
                type="text"
                placeholder="Dapur Lokala Surakarta"
                {...depotForm.register('name')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              {depotForm.formState.errors.name && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {depotForm.formState.errors.name.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="depot-address"
                className="block text-sm font-semibold text-foreground"
              >
                Alamat Lengkap Dapur
              </label>
              <input
                id="depot-address"
                type="text"
                placeholder="Jl. Slamet Riyadi No. 200, Laweyan, Surakarta"
                {...depotForm.register('address')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              {depotForm.formState.errors.address && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {depotForm.formState.errors.address.message}
                </p>
              )}
            </div>
          </div>

          <GoogleMapPicker
            coordinates={depotPin}
            addressSearchQuery={watchedDepotAddress}
            onChange={handleDepotPinChange}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="font-mono text-xs text-muted-foreground sm:text-sm">
              Koordinat dapur aktif di form: {depotPin.latitude.toFixed(6)},{' '}
              {depotPin.longitude.toFixed(6)}
            </p>
            <Button type="submit" disabled={saveDepotMutation.isPending}>
              {saveDepotMutation.isPending ? 'Menyimpan...' : 'Simpan Lokasi Dapur'}
            </Button>
          </div>
        </form>
      </Card>

      {/* 2. Pengaturan Ongkir >10 km & Radius Maksimal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="border border-border lg:col-span-6">
          <div className="space-y-1">
            <Badge tone="pill">2 · Tarif Ongkir &amp; Radius Layanan</Badge>
            <CardTitle className="pt-1 text-2xl text-primary">
              Biaya Ongkir di Atas Radius Gratis
            </CardTitle>
            <CardDescription className="text-sm">
              Gratis ongkir hingga radius gratis (default 10 km). Di luar jarak tersebut, sistem
              membulatkan kelebihan km ke atas dikali tarif per km untuk setiap sesi antar (tidak
              dikali jumlah box).
            </CardDescription>
          </div>

          {deliveryNotice && (
            <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
              {deliveryNotice}
            </div>
          )}
          {deliveryError && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
            >
              {deliveryError}
            </div>
          )}

          <form
            onSubmit={deliveryForm.handleSubmit((values) => saveDeliveryMutation.mutate(values))}
            className="space-y-4 pt-2"
            noValidate
          >
            <div>
              <label
                htmlFor="free-radius-km"
                className="block text-sm font-semibold text-foreground"
              >
                Radius Gratis Ongkir dari Dapur (km)
              </label>
              <input
                id="free-radius-km"
                type="number"
                min={0}
                step={1}
                {...deliveryForm.register('freeRadiusKm', { valueAsNumber: true })}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Default 10 km (sesuai informasi gratis ongkir dalam 10 km di halaman depan).
              </p>
              {deliveryForm.formState.errors.freeRadiusKm && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {deliveryForm.formState.errors.freeRadiusKm.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="fee-per-km" className="block text-sm font-semibold text-foreground">
                Tarif Ongkir per km di Atas Radius Gratis (Rupiah / km)
              </label>
              <input
                id="fee-per-km"
                type="number"
                min={0}
                step={500}
                placeholder="Contoh: 2500"
                {...deliveryForm.register('feePerKm', { valueAsNumber: true })}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Contoh: dengan radius gratis 10 km dan tarif Rp 2.500/km, jarak 12,2 km dikenai 3 km
                × Rp 2.500 = Rp 7.500 per sesi.
              </p>
              {deliveryForm.formState.errors.feePerKm && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {deliveryForm.formState.errors.feePerKm.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="max-radius-km"
                className="block text-sm font-semibold text-foreground"
              >
                Batas Jangkauan Maksimal Pengantaran (km, Opsional)
              </label>
              <input
                id="max-radius-km"
                type="text"
                inputMode="numeric"
                placeholder="Kosongkan bila tanpa batas (mis. isi 25 untuk maks 25 km)"
                {...deliveryForm.register('maxRadiusText')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Alamat pelanggan yang melebihi batas ini otomatis ditolak saat checkout.
              </p>
              {deliveryForm.formState.errors.maxRadiusText && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {deliveryForm.formState.errors.maxRadiusText.message}
                </p>
              )}
            </div>

            <div className="pt-2">
              <Button type="submit" disabled={saveDeliveryMutation.isPending}>
                {saveDeliveryMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan Ongkir'}
              </Button>
            </div>
          </form>
        </Card>

        {/* 3. Simulasi Jarak & Ongkir Otomatis ke Server */}
        <Card className="border border-border bg-muted/60 lg:col-span-6">
          <div className="space-y-1">
            <Badge tone="accent">3 · Simulasi Kalkulasi Server</Badge>
            <CardTitle className="pt-1 text-2xl text-primary">
              Uji Jarak Lurus &amp; Ongkir Otomatis
            </CardTitle>
            <CardDescription className="text-sm">
              Uji koordinat atau alamat tujuan langsung ke server (
              <code className="rounded bg-card px-1.5 py-0.5 text-xs">
                POST /admin/settings/delivery-quote
              </code>
              ) menggunakan pengaturan dapur &amp; ongkir yang sedang tersimpan.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant={quoteMode === 'coordinates' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setQuoteMode('coordinates')}
            >
              Uji Koordinat / Link Maps
            </Button>
            <Button
              type="button"
              variant={quoteMode === 'address' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setQuoteMode('address')}
            >
              Uji Teks Alamat
            </Button>
          </div>

          {quoteMode === 'coordinates' ? (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuoteLatText('-7.558900');
                    setQuoteLngText('110.856200');
                  }}
                  className="min-h-[38px] rounded-pill border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-pill"
                >
                  Contoh ≤ 10 km (Jebres Solo)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuoteLatText('-7.555000');
                    setQuoteLngText('110.945000');
                  }}
                  className="min-h-[38px] rounded-pill border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-pill"
                >
                  Contoh &gt; 10 km (Karanganyar ~13 km)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuoteLatText('-7.530500');
                    setQuoteLngText('110.595500');
                  }}
                  className="min-h-[38px] rounded-pill border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-pill"
                >
                  Contoh Jauh (Boyolali ~26 km)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="quote-lat"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Latitude Tujuan
                  </label>
                  <input
                    id="quote-lat"
                    type="text"
                    value={quoteLatText}
                    onChange={(e) => setQuoteLatText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quote-lng"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Longitude Tujuan
                  </label>
                  <input
                    id="quote-lng"
                    type="text"
                    value={quoteLngText}
                    onChange={(e) => setQuoteLngText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-sm text-foreground"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="quote-paste-url" className="sr-only">
                  Tempel link Google Maps tujuan
                </label>
                <input
                  id="quote-paste-url"
                  type="text"
                  value={quotePasteInput}
                  onChange={(e) => setQuotePasteInput(e.target.value)}
                  placeholder="Atau tempel link Google Maps (@lat,lng) lalu klik Terapkan"
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground sm:text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleApplyQuotePaste}
                  className="shrink-0"
                >
                  Terapkan
                </Button>
              </div>
            </div>
          ) : (
            <div className="pt-1">
              <label
                htmlFor="quote-address"
                className="block text-xs font-semibold text-foreground"
              >
                Alamat Tujuan Simulasi
              </label>
              <input
                id="quote-address"
                type="text"
                value={quoteAddressText}
                onChange={(e) => setQuoteAddressText(e.target.value)}
                placeholder="Contoh: Jl. Ahmad Yani No. 50, Kartasura"
                className="mt-1 w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
          )}

          <div className="pt-1">
            <Button
              type="button"
              onClick={() => quoteMutation.mutate()}
              disabled={quoteMutation.isPending}
            >
              {quoteMutation.isPending
                ? 'Menghitung di Server...'
                : 'Hitung Jarak & Ongkir Otomatis'}
            </Button>
          </div>

          {quoteError && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
            >
              {quoteError}
            </div>
          )}

          {quoteResult && (
            <div className="space-y-2 rounded-2xl border border-border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">Hasil Perhitungan Server</span>
                <span
                  className={
                    quoteResult.inRange
                      ? 'rounded-pill bg-pill px-3 py-1 text-xs font-semibold text-pill-foreground'
                      : 'rounded-pill bg-red-100 px-3 py-1 text-xs font-semibold text-red-900'
                  }
                >
                  {quoteResult.inRange ? 'Dalam Jangkauan Layanan' : 'Di Luar Jangkauan Maksimal'}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Jarak Garis Lurus dari Dapur</dt>
                  <dd className="font-heading text-xl font-semibold text-primary">
                    {quoteResult.distanceKm} km
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Ongkir Otomatis per Sesi</dt>
                  <dd className="font-heading text-xl font-semibold text-foreground">
                    {quoteResult.inRange && quoteResult.deliveryFee !== null
                      ? formatDeliveryFee(quoteResult.deliveryFee)
                      : 'Pesanan Ditolak Otomatis'}
                  </dd>
                </div>
              </dl>

              <p className="border-t border-border pt-2 text-xs text-muted-foreground">
                Radius gratis aktif: <strong>{quoteResult.freeRadiusKm} km</strong> · Kelebihan km
                tertagih: <strong>{quoteResult.billableExtraKm} km</strong> ×{' '}
                <strong>{formatRupiah(quoteResult.feePerKm)}/km</strong>
                {quoteResult.maxRadiusKm !== null
                  ? ` · Maks jangkauan: ${quoteResult.maxRadiusKm} km`
                  : ' · Maks jangkauan: Tanpa batas'}
              </p>
            </div>
          )}
        </Card>
      </div>

      {/* 4. Jadwal Operasional 2 Sesi (WIB), Cut-off, Pembatalan, Kapasitas & Sektor */}
      <Card className="border border-border">
        <div className="space-y-1">
          <Badge tone="pill">4 · Jadwal Sesi WIB, Cut-off &amp; Kapasitas Kurir</Badge>
          <CardTitle className="pt-1 text-2xl text-primary sm:text-[28px]">
            Jam Masak Chef, Jam Antar Kurir &amp; Pengelompokan Zona
          </CardTitle>
          <CardDescription className="text-sm sm:text-base">
            Semua waktu berlaku dalam zona <strong>Asia/Jakarta (WIB)</strong> pada hari operasional
            Senin–Sabtu. Urutan jam wajib: mulai masak &lt; selesai masak ≤ mulai antar &lt; selesai
            antar.
          </CardDescription>
        </div>

        {scheduleNotice && (
          <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
            {scheduleNotice}
          </div>
        )}
        {scheduleError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
          >
            {scheduleError}
          </div>
        )}

        <form
          onSubmit={scheduleForm.handleSubmit((values) => saveScheduleMutation.mutate(values))}
          className="space-y-6 pt-2"
          noValidate
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Sesi Makan Siang (LUNCH) */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/60 p-5">
              <div>
                <Badge tone="pill">Sesi Makan Siang (LUNCH)</Badge>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Default: Chef 08:00–10:00 WIB, Kurir 10:00–12:00 WIB
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="lunch-chef-start"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Chef Mulai Masak
                  </label>
                  <input
                    id="lunch-chef-start"
                    type="time"
                    {...scheduleForm.register('windows.LUNCH.chefStart')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lunch-chef-end"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Chef Selesai Masak
                  </label>
                  <input
                    id="lunch-chef-end"
                    type="time"
                    {...scheduleForm.register('windows.LUNCH.chefEnd')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lunch-courier-start"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kurir Mulai Antar
                  </label>
                  <input
                    id="lunch-courier-start"
                    type="time"
                    {...scheduleForm.register('windows.LUNCH.courierStart')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lunch-courier-end"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kurir Selesai Antar
                  </label>
                  <input
                    id="lunch-courier-end"
                    type="time"
                    {...scheduleForm.register('windows.LUNCH.courierEnd')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              {scheduleForm.formState.errors.windows?.LUNCH && (
                <p className="text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.windows.LUNCH.root?.message ??
                    scheduleForm.formState.errors.windows.LUNCH.chefStart?.message ??
                    scheduleForm.formState.errors.windows.LUNCH.chefEnd?.message ??
                    scheduleForm.formState.errors.windows.LUNCH.courierStart?.message ??
                    scheduleForm.formState.errors.windows.LUNCH.courierEnd?.message}
                </p>
              )}
            </div>

            {/* Sesi Makan Malam (DINNER) */}
            <div className="space-y-4 rounded-2xl border border-border bg-muted/60 p-5">
              <div>
                <Badge tone="pill">Sesi Makan Sore / Malam (DINNER)</Badge>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Default: Chef 13:00–15:00 WIB, Kurir 15:00–18:00 WIB
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="dinner-chef-start"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Chef Mulai Masak
                  </label>
                  <input
                    id="dinner-chef-start"
                    type="time"
                    {...scheduleForm.register('windows.DINNER.chefStart')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dinner-chef-end"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Chef Selesai Masak
                  </label>
                  <input
                    id="dinner-chef-end"
                    type="time"
                    {...scheduleForm.register('windows.DINNER.chefEnd')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dinner-courier-start"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kurir Mulai Antar
                  </label>
                  <input
                    id="dinner-courier-start"
                    type="time"
                    {...scheduleForm.register('windows.DINNER.courierStart')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dinner-courier-end"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Kurir Selesai Antar
                  </label>
                  <input
                    id="dinner-courier-end"
                    type="time"
                    {...scheduleForm.register('windows.DINNER.courierEnd')}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              {scheduleForm.formState.errors.windows?.DINNER && (
                <p className="text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.windows.DINNER.root?.message ??
                    scheduleForm.formState.errors.windows.DINNER.chefStart?.message ??
                    scheduleForm.formState.errors.windows.DINNER.chefEnd?.message ??
                    scheduleForm.formState.errors.windows.DINNER.courierStart?.message ??
                    scheduleForm.formState.errors.windows.DINNER.courierEnd?.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="order-cutoff-hours"
                className="block text-sm font-semibold text-foreground"
              >
                Cut-off Pemesanan (jam)
              </label>
              <input
                id="order-cutoff-hours"
                type="number"
                min={0}
                step={1}
                {...scheduleForm.register('orderCutoffHours', { valueAsNumber: true })}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Jam sebelum Chef mulai masak sesi terkait (default 12 jam).
              </p>
              {scheduleForm.formState.errors.orderCutoffHours && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.orderCutoffHours.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cancel-window-hours"
                className="block text-sm font-semibold text-foreground"
              >
                Batas Pembatalan (jam)
              </label>
              <input
                id="cancel-window-hours"
                type="number"
                min={0}
                step={1}
                {...scheduleForm.register('cancellationWindowHours', { valueAsNumber: true })}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Batas ajukan refund per sesi sebelum Chef mulai masak (default 12 jam).
              </p>
              {scheduleForm.formState.errors.cancellationWindowHours && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.cancellationWindowHours.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="courier-capacity"
                className="block text-sm font-semibold text-foreground"
              >
                Kapasitas Kurir / Sesi (stop)
              </label>
              <input
                id="courier-capacity"
                type="number"
                min={1}
                max={200}
                step={1}
                {...scheduleForm.register('defaultCourierCapacity', { valueAsNumber: true })}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Maksimal titik antar per kurir per jadwal tanggal + sesi (default 20).
              </p>
              {scheduleForm.formState.errors.defaultCourierCapacity && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.defaultCourierCapacity.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="zone-sector" className="block text-sm font-semibold text-foreground">
                Sektor Zona Mata Angin
              </label>
              <Controller
                control={scheduleForm.control}
                name="zoneSectorCount"
                render={({ field }) => (
                  <Select
                    id="zone-sector"
                    value={field.value}
                    onChange={field.onChange}
                    options={[
                      { value: '4', label: '4 Sektor (Utara, Timur, Selatan, Barat)' },
                      { value: '8', label: '8 Sektor (U, TL, T, TG, S, BD, B, BL)' },
                    ]}
                    className="mt-1.5"
                  />
                )}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Dipakai pada perhitungan sweep arah mata angin dari titik dapur.
              </p>
              {scheduleForm.formState.errors.zoneSectorCount && (
                <p className="mt-1 text-xs font-medium text-red-800">
                  {scheduleForm.formState.errors.zoneSectorCount.message}
                </p>
              )}
            </div>
          </div>

          <div>
            <Button type="submit" disabled={saveScheduleMutation.isPending}>
              {saveScheduleMutation.isPending
                ? 'Menyimpan...'
                : 'Simpan Jadwal, Cut-off & Kapasitas'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="border border-border p-6">
        <div className="mb-4">
          <CardTitle className="font-heading text-xl">Rekening Bank Utama (Transfer Manual)</CardTitle>
          <CardDescription className="mt-1">
            Pengaturan rekening tujuan utama yang dipakai server saat membuat tagihan Transfer Bank
            (<code className="rounded bg-muted px-1 py-0.5 text-xs">PAYMENT_PROVIDER=manual</code>).
          </CardDescription>
        </div>

        {bankError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {bankError}
          </div>
        )}
        {bankNotice && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {bankNotice}
          </div>
        )}

        <form
          onSubmit={bankForm.handleSubmit((values) => saveBankMutation.mutate(values))}
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
          noValidate
        >
          <div>
            <label htmlFor="bank-name" className="block text-sm font-semibold text-foreground">
              Nama Bank
            </label>
            <input
              id="bank-name"
              type="text"
              placeholder="BCA"
              {...bankForm.register('bankName')}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {bankForm.formState.errors.bankName && (
              <p className="mt-1 text-xs font-medium text-red-800">
                {bankForm.formState.errors.bankName.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="bank-number" className="block text-sm font-semibold text-foreground">
              Nomor Rekening
            </label>
            <input
              id="bank-number"
              type="text"
              inputMode="numeric"
              placeholder="7850861531"
              {...bankForm.register('accountNumber')}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 font-mono text-sm text-foreground"
            />
            {bankForm.formState.errors.accountNumber && (
              <p className="mt-1 text-xs font-medium text-red-800">
                {bankForm.formState.errors.accountNumber.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="bank-holder" className="block text-sm font-semibold text-foreground">
              Nama Pemilik Rekening
            </label>
            <input
              id="bank-holder"
              type="text"
              placeholder="INTAN AYU SAFITRI"
              {...bankForm.register('accountHolderName')}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
            {bankForm.formState.errors.accountHolderName && (
              <p className="mt-1 text-xs font-medium text-red-800">
                {bankForm.formState.errors.accountHolderName.message}
              </p>
            )}
          </div>

          <div className="sm:col-span-3">
            <Button type="submit" disabled={saveBankMutation.isPending}>
              {saveBankMutation.isPending ? 'Menyimpan...' : 'Simpan Rekening Bank'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
