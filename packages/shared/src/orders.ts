// Order / Address Zod schemas (M4).
// Source of truth: docs/PRD.md U-02 (alamat + geocoding), U-04 (pilih paket + hari),
// U-05 (catatan per hari maks 200 char), U-06 (checkout, total dari server),
// U-07 (lihat status dan riwayat sendiri), §5 (siklus status), §8 (geocoding).
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';
import { MealSlotSchema } from './packages';

export const OrderStatusEnum = z.enum([
  'DRAFT',
  'PENDING_PAYMENT',
  'PAID',
  'EXPIRED',
  'CANCELLED',
]);

export const OrderDayStatusEnum = z.enum([
  'SCHEDULED',
  'CANCEL_PENDING',
  'CANCELLED',
  'IN_PRODUCTION',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
]);

// ---- Alamat (U-02, §8 geocoding) ----

export const AddressInputSchema = z
  .object({
    label: z.string().min(1, { message: 'Label alamat wajib diisi' }).max(100),
    street: z.string().min(1, { message: 'Jalan wajib diisi' }).max(255),
    city: z.string().min(1, { message: 'Kota wajib diisi' }).max(100),
    postalCode: z
      .string()
      .min(1, { message: 'Kode pos wajib diisi' })
      .max(20, { message: 'Kode pos terlalu panjang' }),
    note: z
      .string()
      .max(200, { message: 'Catatan patokan maksimal 200 karakter' })
      .optional()
      .nullable(),
    latitude: z
      .number({ invalid_type_error: 'Latitude harus berupa angka' })
      .finite({ message: 'Latitude tidak valid' })
      .min(-90, { message: 'Latitude minimal -90' })
      .max(90, { message: 'Latitude maksimal 90' })
      .optional(),
    longitude: z
      .number({ invalid_type_error: 'Longitude harus berupa angka' })
      .finite({ message: 'Longitude tidak valid' })
      .min(-180, { message: 'Longitude minimal -180' })
      .max(180, { message: 'Longitude maksimal 180' })
      .optional(),
  })
  .refine(
    (val) =>
      (val.latitude === undefined && val.longitude === undefined) ||
      (val.latitude !== undefined && val.longitude !== undefined),
    {
      message: 'Latitude dan longitude harus dikirim berpasangan',
      path: ['latitude'],
    },
  );

export const AddressResponseSchema = z.object({
  id: z.string(),
  label: z.string(),
  street: z.string(),
  city: z.string(),
  postalCode: z.string(),
  note: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AddressInput = z.infer<typeof AddressInputSchema>;
export type AddressResponse = z.infer<typeof AddressResponseSchema>;

// ---- Pesanan (U-04, U-06) ----

// Batas jumlah box per sesi (satu sesi = satu kali antar, berapa pun box-nya).
export const ORDER_DAY_MAX_QUANTITY = 20;

export const OrderDayInputSchema = z.object({
  dayOfWeek: z
    .number()
    .int({ message: 'Hari harus bilangan bulat' })
    .min(1, { message: 'Hari minimal 1 (Senin)' })
    .max(6, { message: 'Hari maksimal 6 (Sabtu)' }),
  mealSlot: MealSlotSchema,
  // Jumlah box pada sesi ini. 1 box berisi seluruh item menu sesi tersebut.
  quantity: z
    .number({ invalid_type_error: 'Jumlah box harus berupa angka' })
    .int({ message: 'Jumlah box harus bilangan bulat' })
    .min(1, { message: 'Jumlah box minimal 1' })
    .max(ORDER_DAY_MAX_QUANTITY, {
      message: `Jumlah box maksimal ${ORDER_DAY_MAX_QUANTITY} per sesi`,
    })
    .default(1),
});

export const WeeklyOrderCreateSchema = z.object({
  weeklyPackageId: z
    .string()
    .min(1, { message: 'Paket mingguan wajib dipilih' }),
  days: z
    .array(OrderDayInputSchema)
    .min(1, { message: 'Minimal satu hari harus dipilih' })
    .refine(
      (days) => {
        const keys = new Set<string>();
        for (const d of days) {
          const key = `${d.dayOfWeek}-${d.mealSlot}`;
          if (keys.has(key)) return false;
          keys.add(key);
        }
        return true;
      },
      {
        message: 'Hari dan sesi tidak boleh duplikat',
        path: ['days'],
      },
    ),
});

export const SingleMenuOrderCreateSchema = z.object({
  singleMenuId: z.string().min(1, { message: 'Menu makanan wajib dipilih' }),
  orderDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal pesanan harus YYYY-MM-DD' }),
  mealSlot: MealSlotSchema,
  quantity: z
    .number({ invalid_type_error: 'Jumlah box harus berupa angka' })
    .int({ message: 'Jumlah box harus bilangan bulat' })
    .min(1, { message: 'Jumlah box minimal 1' })
    .max(ORDER_DAY_MAX_QUANTITY, {
      message: `Jumlah box maksimal ${ORDER_DAY_MAX_QUANTITY} per sesi`,
    })
    .default(1),
  note: z
    .string()
    .max(200, { message: 'Catatan maksimal 200 karakter' })
    .optional()
    .nullable(),
});

export const OrderCreateSchema = z.union([
  WeeklyOrderCreateSchema,
  SingleMenuOrderCreateSchema,
]);

export const OrderResponseSchema = z.object({
  id: z.string(),
  status: OrderStatusEnum,
  totalAmount: z.number(),
  deliveryFee: z.number(),
  weekStart: z.string(),
  weekEnd: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  orderDays: z.array(
    z.object({
      id: z.string(),
      dayOfWeek: z.number(),
      mealSlot: MealSlotSchema,
      status: OrderDayStatusEnum,
      quantity: z.number(),
      dayPrice: z.number(),
      deliveryFee: z.number(),
      note: z.string().nullable(),
    }),
  ),
});

export type OrderCreateInput = z.infer<typeof OrderCreateSchema>;
export type OrderResponse = z.infer<typeof OrderResponseSchema>;

// ---- Catatan per hari (U-05) ----

export const OrderNoteSchema = z.object({
  note: z
    .string()
    .max(200, { message: 'Catatan maksimal 200 karakter' })
    .optional()
    .nullable(),
});

export type OrderNoteInput = z.infer<typeof OrderNoteSchema>;