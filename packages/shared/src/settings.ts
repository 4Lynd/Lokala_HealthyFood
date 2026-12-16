// Settings Zod schemas (M3).
// Source of truth: docs/PRD.md A-05 (pengaturan: depot, cut-off, batas pembatalan,
// jendela bayar, kapasitas kurir, jumlah sektor).
import { z } from 'zod';

export const SettingsValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.unknown()),
  z.object({}).passthrough(),
]);

export const SettingsPatchSchema = z.object({
  key: z.string().min(1, { message: 'Kunci setting wajib diisi' }),
  value: SettingsValueSchema,
  description: z.string().optional().nullable(),
});

export const SettingsResponseSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.unknown(),
  description: z.string().nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string(),
});

export type SettingsPatchInput = z.infer<typeof SettingsPatchSchema>;
export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;

// ---- Pengaturan ongkir ----
// Ongkir dihitung server saat POST /orders dari jarak garis lurus depot → alamat.
// Semua nilai disimpan sebagai skalar angka (bilangan bulat) di tabel settings.
export const DEPOT_SETTING_KEY = 'depot';
export const FREE_DELIVERY_RADIUS_KM_KEY = 'free_delivery_radius_km';
export const DELIVERY_FEE_PER_KM_KEY = 'delivery_fee_per_km';
export const MAX_DELIVERY_RADIUS_KM_KEY = 'max_delivery_radius_km';

// Default: gratis ongkir sampai 10 km, tarif 0 (belum diisi admin),
// max tanpa batas (null).
export const DELIVERY_SETTING_DEFAULTS: {
  freeRadiusKm: number;
  feePerKm: number;
  maxRadiusKm: number | null;
} = {
  freeRadiusKm: 10,
  feePerKm: 0,
  maxRadiusKm: null,
};

const NonNegativeIntSettingSchema = z
  .number({ invalid_type_error: 'Nilai harus berupa angka' })
  .int({ message: 'Nilai harus bilangan bulat' })
  .min(0, { message: 'Nilai tidak boleh negatif' });

/** Validasi nilai per key ongkir (dipakai PATCH /admin/settings). */
export const DELIVERY_SETTING_VALUE_SCHEMAS: Record<string, z.ZodType<unknown>> = {
  [FREE_DELIVERY_RADIUS_KM_KEY]: NonNegativeIntSettingSchema,
  [DELIVERY_FEE_PER_KM_KEY]: NonNegativeIntSettingSchema,
  // null = tanpa batas radius pengantaran.
  [MAX_DELIVERY_RADIUS_KM_KEY]: NonNegativeIntSettingSchema.nullable(),
};

// ---- Jam kerja sesi (chef memasak, kurir mengantar) ----
// Disimpan sebagai satu setting JSON berisi dua sesi, supaya admin bisa mengubah
// jadwalnya lewat UI (GET/PATCH /admin/settings) tanpa perlu deploy ulang.
export const MEAL_SLOT_WINDOWS_KEY = 'meal_slot_windows';

const TimeOfDaySchema = z
  .string({ invalid_type_error: 'Jam harus berupa teks HH:MM' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Jam harus format HH:MM (24 jam)' });

function toMinutes(time: string): number {
  const [hour, minute] = time.split(':');
  return Number(hour) * 60 + Number(minute);
}

const MealSlotWindowSchema = z
  .object({
    chefStart: TimeOfDaySchema,
    chefEnd: TimeOfDaySchema,
    courierStart: TimeOfDaySchema,
    courierEnd: TimeOfDaySchema,
  })
  .refine((v) => toMinutes(v.chefStart) < toMinutes(v.chefEnd), {
    message: 'Jam mulai masak harus sebelum jam selesai masak',
  })
  .refine((v) => toMinutes(v.chefEnd) <= toMinutes(v.courierStart), {
    message: 'Kurir tidak boleh mulai mengantar sebelum masak selesai',
  })
  .refine((v) => toMinutes(v.courierStart) < toMinutes(v.courierEnd), {
    message: 'Jam mulai antar harus sebelum jam selesai antar',
  });

export const MealSlotWindowsSchema = z.object({
  LUNCH: MealSlotWindowSchema,
  DINNER: MealSlotWindowSchema,
});

export interface MealSlotWindow {
  chefStart: string;
  chefEnd: string;
  courierStart: string;
  courierEnd: string;
}

export interface MealSlotWindows {
  LUNCH: MealSlotWindow;
  DINNER: MealSlotWindow;
}

// Default (WIB): LUNCH chef 08.00-10.00, kurir 10.00-12.00;
// DINNER chef 13.00-15.00, kurir 15.00-18.00.
export const MEAL_SLOT_WINDOWS_DEFAULT: MealSlotWindows = {
  LUNCH: {
    chefStart: '08:00',
    chefEnd: '10:00',
    courierStart: '10:00',
    courierEnd: '12:00',
  },
  DINNER: {
    chefStart: '13:00',
    chefEnd: '15:00',
    courierStart: '15:00',
    courierEnd: '18:00',
  },
};

export const ORDER_CUTOFF_HOURS_KEY = 'order_cutoff_hours';
export const ORDER_CUTOFF_HOURS_DEFAULT = 12;
export const CANCELLATION_WINDOW_HOURS_KEY = 'cancellation_window_hours';
export const CANCELLATION_WINDOW_HOURS_DEFAULT = 12;

// ---- Pengaturan lokasi dapur (depot), kapasitas kurir, dan sektor zona ----
export const DepotSettingSchema = z.object({
  name: z
    .string({ invalid_type_error: 'Nama dapur harus berupa teks' })
    .trim()
    .min(1, { message: 'Nama dapur wajib diisi' })
    .max(150, { message: 'Nama dapur maksimal 150 karakter' }),
  address: z
    .string({ invalid_type_error: 'Alamat dapur harus berupa teks' })
    .trim()
    .min(1, { message: 'Alamat dapur wajib diisi' })
    .max(300, { message: 'Alamat dapur maksimal 300 karakter' }),
  latitude: z
    .number({ invalid_type_error: 'Latitude dapur harus berupa angka' })
    .refine((v) => Number.isFinite(v) && v >= -90 && v <= 90, {
      message: 'Latitude dapur harus di antara -90 sampai 90',
    }),
  longitude: z
    .number({ invalid_type_error: 'Longitude dapur harus berupa angka' })
    .refine((v) => Number.isFinite(v) && v >= -180 && v <= 180, {
      message: 'Longitude dapur harus di antara -180 sampai 180',
    }),
});

export type DepotSetting = z.infer<typeof DepotSettingSchema>;

export const DEFAULT_COURIER_CAPACITY_KEY = 'default_courier_capacity';
export const DEFAULT_COURIER_CAPACITY_DEFAULT = 20;

export const CourierCapacitySettingSchema = z
  .number({ invalid_type_error: 'Kapasitas kurir harus berupa angka' })
  .int({ message: 'Kapasitas kurir harus bilangan bulat' })
  .min(1, { message: 'Kapasitas kurir minimal 1 stop per sesi' })
  .max(200, { message: 'Kapasitas kurir maksimal 200 stop per sesi' });

export const ZONE_SECTOR_COUNT_KEY = 'zone_sector_count';
export const ZONE_SECTOR_COUNT_DEFAULT = 4;

export const ZoneSectorCountSettingSchema = z.union([z.literal(4), z.literal(8)], {
  errorMap: () => ({ message: 'Jumlah sektor zona harus 4 atau 8' }),
});

// ---- Pengaturan rekening bank tujuan & QRIS DANA Bisnis untuk pembayaran manual ----
export const PAYMENT_BANK_ACCOUNT_KEY = 'payment_bank_account';
export const PAYMENT_QRIS_IMAGE_KEY = 'payment_qris_image';

export const PaymentBankAccountSettingSchema = z
  .object({
    bankName: z
      .string({ invalid_type_error: 'Nama bank harus berupa teks' })
      .trim()
      .min(1, { message: 'Nama bank wajib diisi' })
      .max(100, { message: 'Nama bank maksimal 100 karakter' }),
    accountNumber: z
      .string({ invalid_type_error: 'Nomor rekening harus berupa teks' })
      .trim()
      .regex(/^[0-9]{5,30}$/, {
        message: 'Nomor rekening harus berupa 5 sampai 30 digit angka',
      }),
    accountHolderName: z
      .string({ invalid_type_error: 'Nama pemilik rekening harus berupa teks' })
      .trim()
      .min(1, { message: 'Nama pemilik rekening wajib diisi' })
      .max(150, { message: 'Nama pemilik rekening maksimal 150 karakter' }),
  })
  .nullable();

export type PaymentBankAccountSetting = z.infer<typeof PaymentBankAccountSettingSchema>;

export const PaymentQrisSettingResponseSchema = z.object({
  configured: z.boolean(),
  uploadedAt: z.string().datetime().nullable(),
  imageUrl: z.string().nullable(),
});

export type PaymentQrisSettingResponse = z.infer<typeof PaymentQrisSettingResponseSchema>;

/** Semua setting yang punya validasi khusus (dipakai PATCH /admin/settings). */
export const SETTING_VALUE_SCHEMAS: Record<string, z.ZodType<unknown>> = {
  ...DELIVERY_SETTING_VALUE_SCHEMAS,
  [DEPOT_SETTING_KEY]: DepotSettingSchema,
  [MEAL_SLOT_WINDOWS_KEY]: MealSlotWindowsSchema,
  [ORDER_CUTOFF_HOURS_KEY]: NonNegativeIntSettingSchema,
  [CANCELLATION_WINDOW_HOURS_KEY]: NonNegativeIntSettingSchema,
  [DEFAULT_COURIER_CAPACITY_KEY]: CourierCapacitySettingSchema,
  [ZONE_SECTOR_COUNT_KEY]: ZoneSectorCountSettingSchema,
  [PAYMENT_BANK_ACCOUNT_KEY]: PaymentBankAccountSettingSchema,
};

// ---- Simulasi jarak garis lurus & ongkir otomatis dari dapur (POST /admin/settings/delivery-quote) ----
export const AdminDeliveryQuoteRequestSchema = z
  .object({
    latitude: z
      .number({ invalid_type_error: 'Latitude harus berupa angka' })
      .refine((v) => Number.isFinite(v) && v >= -90 && v <= 90, {
        message: 'Latitude harus di antara -90 sampai 90',
      })
      .optional(),
    longitude: z
      .number({ invalid_type_error: 'Longitude harus berupa angka' })
      .refine((v) => Number.isFinite(v) && v >= -180 && v <= 180, {
        message: 'Longitude harus di antara -180 sampai 180',
      })
      .optional(),
    address: z
      .string({ invalid_type_error: 'Alamat simulasi harus berupa teks' })
      .trim()
      .max(300, { message: 'Alamat simulasi maksimal 300 karakter' })
      .optional(),
  })
  .refine(
    (val) =>
      (val.latitude !== undefined && val.longitude !== undefined) ||
      (val.latitude === undefined &&
        val.longitude === undefined &&
        Boolean(val.address && val.address.length > 0)),
    {
      message: 'Isi pasangan koordinat (latitude & longitude) atau teks alamat untuk simulasi',
    },
  );

export type AdminDeliveryQuoteRequest = z.infer<typeof AdminDeliveryQuoteRequestSchema>;

export const AdminDeliveryQuoteResponseSchema = z.object({
  targetLatitude: z.number(),
  targetLongitude: z.number(),
  resolvedFromAddress: z.boolean(),
  depotLatitude: z.number(),
  depotLongitude: z.number(),
  distanceKm: z.number().nonnegative(),
  billableExtraKm: z.number().int().nonnegative(),
  freeRadiusKm: z.number().int().nonnegative(),
  feePerKm: z.number().int().nonnegative(),
  maxRadiusKm: z.number().int().nonnegative().nullable(),
  inRange: z.boolean(),
  deliveryFee: z.number().int().nonnegative().nullable(),
});

export type AdminDeliveryQuoteResponse = z.infer<typeof AdminDeliveryQuoteResponseSchema>;