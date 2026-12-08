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

/** Semua setting yang punya validasi khusus (dipakai PATCH /admin/settings). */
export const SETTING_VALUE_SCHEMAS: Record<string, z.ZodType<unknown>> = {
  ...DELIVERY_SETTING_VALUE_SCHEMAS,
  [MEAL_SLOT_WINDOWS_KEY]: MealSlotWindowsSchema,
  [ORDER_CUTOFF_HOURS_KEY]: NonNegativeIntSettingSchema,
  [CANCELLATION_WINDOW_HOURS_KEY]: NonNegativeIntSettingSchema,
};