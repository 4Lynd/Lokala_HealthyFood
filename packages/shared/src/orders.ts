// Order / Address Zod schemas (M4).
// Source of truth: docs/PRD.md U-02 (alamat + geocoding), U-04 (pilih paket + hari),
// U-05 (catatan per hari maks 200 char), U-06 (checkout, total dari server),
// U-07 (lihat status dan riwayat sendiri), §5 (siklus status), §8 (geocoding).
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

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

export const AddressInputSchema = z.object({
  label: z.string().min(1, { message: 'Label alamat wajib diisi' }).max(100),
  street: z.string().min(1, { message: 'Jalan wajib diisi' }).max(255),
  city: z.string().min(1, { message: 'Kota wajib diisi' }).max(100),
  postalCode: z
    .string()
    .min(1, { message: 'Kode pos wajib diisi' })
    .max(20, { message: 'Kode pos terlalu panjang' }),
});

export const AddressResponseSchema = z.object({
  id: z.string(),
  label: z.string(),
  street: z.string(),
  city: z.string(),
  postalCode: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AddressInput = z.infer<typeof AddressInputSchema>;
export type AddressResponse = z.infer<typeof AddressResponseSchema>;

// ---- Pesanan (U-04, U-06) ----

export const OrderCreateSchema = z.object({
  weeklyPackageId: z
    .string()
    .min(1, { message: 'Paket mingguan wajib dipilih' }),
  dayOfWeek: z
    .array(
      z
        .number()
        .int({ message: 'Hari harus bilangan bulat' })
        .min(1, { message: 'Hari minimal 1 (Senin)' })
        .max(7, { message: 'Hari maksimal 7 (Minggu)' }),
    )
    .min(1, { message: 'Minimal satu hari harus dipilih' }),
});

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
      status: OrderDayStatusEnum,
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