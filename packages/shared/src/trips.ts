// Trip kurir Zod schemas (P9 Tahap 2).
// Source of truth: docs/PRD.md K-01..K-05 dan bagian 8.
// - POST /courier/trips : Mulai Trip per (kurir, tanggal, sesi).
// - POST /courier/trips/:id/select-route : pilih salah satu opsi rute A-D.
// - PATCH /courier/stops/:id : DELIVERED (foto wajib) atau FAILED (alasan wajib).
import { z } from 'zod';

import { MealSlotSchema } from './packages';

export const TripCreateBodySchema = z.object({
  date: z
    .string({ required_error: 'Tanggal wajib diisi (YYYY-MM-DD)' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' }),
  slot: MealSlotSchema,
});

export type TripCreateInput = z.infer<typeof TripCreateBodySchema>;

export const RouteOptionNameSchema = z.enum(['A', 'B', 'C', 'D']);

export const TripSelectRouteBodySchema = z.object({
  option: RouteOptionNameSchema,
});

export type TripSelectRouteInput = z.infer<typeof TripSelectRouteBodySchema>;

export const STOP_FAILED_REASON_MAX_LENGTH = 300;

// Field teks pada multipart PATCH /courier/stops/:id (foto dikirim sebagai file `photo`).
export const StopPatchFieldsSchema = z.object({
  status: z.enum(['DELIVERED', 'FAILED'], {
    errorMap: () => ({ message: 'Status harus DELIVERED atau FAILED' }),
  }),
  reason: z
    .string()
    .trim()
    .max(STOP_FAILED_REASON_MAX_LENGTH, {
      message: `Alasan maksimal ${STOP_FAILED_REASON_MAX_LENGTH} karakter`,
    })
    .optional(),
});

export type StopPatchFields = z.infer<typeof StopPatchFieldsSchema>;

// Foto bukti terkirim: dipaksa dari kamera di aplikasi mobile; server hanya memvalidasi
// tipe (magic bytes) dan ukuran.
export const PROOF_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ProofPhotoMimeType = (typeof PROOF_PHOTO_MIME_TYPES)[number];

export const TripStatusSchema = z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
export type TripStatus = z.infer<typeof TripStatusSchema>;

export const StopStatusSchema = z.enum(['PENDING', 'DELIVERED', 'FAILED']);
export type StopStatus = z.infer<typeof StopStatusSchema>;

export const TripIdParamSchema = z.object({
  id: z.string().min(1),
});

export const StopIdParamSchema = z.object({
  id: z.string().min(1),
});

export const RouteOptionResponseSchema = z.object({
  option: z.string(),
  totalDistanceMeters: z.number().int(),
  totalDurationSeconds: z.number().int(),
  stopIds: z.array(z.string()),
  estimated: z.boolean(),
  polyline: z.string().nullable(),
});

export type RouteOptionResponse = z.infer<typeof RouteOptionResponseSchema>;

export const TripStopResponseSchema = z.object({
  id: z.string(),
  orderDayId: z.string(),
  stopOrder: z.number().int(),
  mealSlot: MealSlotSchema,
  quantity: z.number().int(),
  status: StopStatusSchema,
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
});

export const TripCreateResponseSchema = z.object({
  trip: z.object({
    id: z.string(),
    status: TripStatusSchema,
    date: z.string(),
    mealSlot: MealSlotSchema,
  }),
  stops: z.array(TripStopResponseSchema),
  routes: z.array(RouteOptionResponseSchema),
  skipped: z.array(
    z.object({
      orderDayId: z.string(),
      reason: z.string(),
    }),
  ),
});

export const TripRoutesResponseSchema = z.object({
  trip: z.object({
    id: z.string(),
    status: TripStatusSchema,
    selectedRoute: z.string().nullable(),
  }),
  routes: z.array(RouteOptionResponseSchema),
});

export const TripSelectRouteResponseSchema = z.object({
  trip: z.object({
    id: z.string(),
    status: TripStatusSchema,
    selectedRoute: RouteOptionNameSchema,
  }),
});

export const StopPatchResponseSchema = z.object({
  id: z.string(),
  orderDayId: z.string(),
  status: z.enum(['DELIVERED', 'FAILED']),
  deliveredAt: z.string().datetime().nullable(),
});

export const TripCompleteResponseSchema = z.object({
  trip: z.object({
    id: z.string(),
    status: z.literal('COMPLETED'),
  }),
});

export const CourierDeliveriesQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' })
    .optional(),
});

export const CourierDeliveryItemSchema = z.object({
  orderDayId: z.string(),
  orderId: z.string(),
  status: z.string(),
  quantity: z.number().int(),
  customerName: z.string().nullable(),
  customerPhone: z.string().nullable(),
  address: z
    .object({
      label: z.string(),
      street: z.string(),
      city: z.string(),
      postalCode: z.string(),
      note: z.string().nullable(),
      latitude: z.number(),
      longitude: z.number(),
    })
    .nullable(),
  orderNote: z.string().nullable(),
  stopId: z.string().nullable(),
  stopStatus: StopStatusSchema.nullable(),
  stopOrder: z.number().int().nullable(),
  failedReason: z.string().nullable(),
  hasProofPhoto: z.boolean(),
});

export type CourierDeliveryItem = z.infer<typeof CourierDeliveryItemSchema>;

export const CourierDeliverySessionSchema = z.object({
  slot: MealSlotSchema,
  window: z.object({
    courierStart: z.string(),
    courierEnd: z.string(),
  }),
  canStartTrip: z.boolean(),
  trip: z
    .object({
      id: z.string(),
      status: TripStatusSchema,
      selectedRoute: z.string().nullable(),
    })
    .nullable(),
  totalStops: z.number().int(),
  totalBoxes: z.number().int(),
  readyCount: z.number().int(),
  items: z.array(CourierDeliveryItemSchema),
});

export type CourierDeliverySession = z.infer<typeof CourierDeliverySessionSchema>;

export const CourierDeliveriesResponseSchema = z.object({
  date: z.string(),
  sessions: z.array(CourierDeliverySessionSchema),
});

export type CourierDeliveriesResponse = z.infer<typeof CourierDeliveriesResponseSchema>;
