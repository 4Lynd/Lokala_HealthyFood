// Assignment Zod schemas (M8).
// Source of truth: docs/PRD.md §8 (zona + penugasan kurir), A-07.
// - POST /admin/assignments/generate : buat penugasan kurir per tanggal untuk order PAID.
// - PATCH /admin/assignments/:id : edit manual penugasan (pindah kurir / urutan stop).
import { z } from 'zod';

export const AssignmentGenerateBodySchema = z.object({
  date: z
    .string()
    .min(1, { message: 'Tanggal wajib diisi (YYYY-MM-DD)' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' }),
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