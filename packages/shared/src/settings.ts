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