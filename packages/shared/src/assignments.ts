// Assignment Zod schemas (M8).
// Source of truth: docs/PRD.md §8 (zona + penugasan kurir), A-07.
// - POST /admin/assignments/generate : buat penugasan kurir per tanggal untuk order PAID.
// - PATCH /admin/assignments/:id : edit manual penugasan (pindah kurir / urutan stop).
import { z } from 'zod';

import { MealSlotSchema } from './packages';

export const AssignmentGenerateBodySchema = z.object({
  date: z
    .string()
    .min(1, { message: 'Tanggal wajib diisi (YYYY-MM-DD)' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' }),
  // Sesi yang di-generate. Kosong = kedua sesi (LUNCH dan DINNER) sekaligus.
  slot: MealSlotSchema.optional().nullable(),
});

export type AssignmentGenerateInput = z.infer<
  typeof AssignmentGenerateBodySchema
>;

export const AssignmentPatchBodySchema = z.object({
  courierId: z.string().optional().nullable(),
  stopOrder: z.number().int().nonnegative().optional().nullable(),
});

export type AssignmentPatchInput = z.infer<typeof AssignmentPatchBodySchema>;

export const AssignmentItemSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  orderDayId: z.string(),
  courierId: z.string(),
  courierEmail: z.string().nullable(),
  dayOfWeek: z.number().int(),
  // Sesi pengantaran: kapasitas kurir dihitung per jadwal (tanggal + sesi).
  mealSlot: MealSlotSchema,
  // Jumlah box pada sesi ini; 1 sesi = 1 stop, berapa pun box-nya.
  quantity: z.number().int().positive(),
  status: z.string(),
  isManual: z.boolean(),
  unassignable: z.boolean(),
  reason: z.string().nullable(),
});

export type AssignmentItem = z.infer<typeof AssignmentItemSchema>;

export const AssignmentGenerateResponseSchema = z.object({
  date: z.string(),
  totalAssignable: z.number().int().nonnegative(),
  totalUnassignable: z.number().int().nonnegative(),
  totalBoxes: z.number().int().nonnegative(),
  assignments: z.array(AssignmentItemSchema),
});

export type AssignmentGenerateResponse = z.infer<
  typeof AssignmentGenerateResponseSchema
>;

export const AssignmentPatchResponseSchema = z.object({
  id: z.string(),
  courierId: z.string(),
  courierEmail: z.string().nullable(),
  stopOrder: z.number().int().nullable(),
  isManual: z.boolean(),
});

export type AssignmentPatchResponse = z.infer<
  typeof AssignmentPatchResponseSchema
>;

export const AssignmentListQuerySchema = z.object({
  date: z
    .string()
    .min(1, { message: 'Tanggal wajib diisi (YYYY-MM-DD)' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' }),
  slot: MealSlotSchema.optional(),
});

export type AssignmentListQuery = z.infer<typeof AssignmentListQuerySchema>;

export const AssignmentOverviewItemSchema = AssignmentItemSchema.extend({
  assigned: z.boolean(),
  customerEmail: z.string(),
  addressLabel: z.string().nullable(),
  city: z.string().nullable(),
  distanceKm: z.number().nonnegative().nullable(),
});

export type AssignmentOverviewItem = z.infer<typeof AssignmentOverviewItemSchema>;

export const AssignmentListResponseSchema = z.object({
  date: z.string(),
  totalAssigned: z.number().int().nonnegative(),
  totalUnassigned: z.number().int().nonnegative(),
  totalUnassignable: z.number().int().nonnegative(),
  totalBoxes: z.number().int().nonnegative(),
  assignments: z.array(AssignmentOverviewItemSchema),
});

export type AssignmentListResponse = z.infer<typeof AssignmentListResponseSchema>;