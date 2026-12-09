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
