// Chef recap & ready Zod schemas (M7).
// Source of truth: docs/PRD.md C-01..C-04, docs/PERMISSIONS.md.
// - GET /chef/recap?date= : jumlah per menu + daftar catatan, hanya order PAID
//   dan order day bukan CANCELLED. CHEF read-only, tanpa data pembayaran.
// - POST /chef/days/:id/ready : tandai order day selesai dimasak (SCHEDULED | IN_PRODUCTION -> READY).
import { z } from 'zod';
import { MealSlotSchema } from './packages';
import { OrderDayStatusEnum } from './orders';

export const ChefRecapQuerySchema = z.object({
  date: z
    .string()
    .min(1, { message: 'Tanggal wajib diisi (YYYY-MM-DD)' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' }),
});

export type ChefRecapQuery = z.infer<typeof ChefRecapQuerySchema>;

// Respons GET /chef/recap?date= — tanpa field pembayaran (payment/invoice/amount/providerRef/dll.)
// dan tanpa identitas/alamat user.
// `items` = total PORSI per jenis menu (item per box x jumlah box).
export const ChefRecapItemSchema = z.object({
  menuItemName: z.string(),
  jumlah: z.number().int().nonnegative(),
});

export const ChefRecapNoteSchema = z.object({
  orderDayId: z.string(),
  dayOfWeek: z.number().int().min(1).max(7),
  mealSlot: MealSlotSchema,
  note: z.string().nullable(),
});

// Rincian per sesi (chef memasak per sesi: LUNCH 08.00-10.00, DINNER 13.00-15.00).
export const ChefRecapSessionSchema = z.object({
  orderDayId: z.string(),
  dayOfWeek: z.number().int().min(1).max(7),
  mealSlot: MealSlotSchema,
  status: OrderDayStatusEnum,
  customerName: z.string(),
  packageName: z.string(),
  quantity: z.number().int().positive(),
  items: z.array(z.string()),
  note: z.string().nullable(),
});

export const ChefRecapResponseSchema = z.object({
  date: z.string(),
  dayOfWeek: z.number().int().min(1).max(7),
  items: z.array(ChefRecapItemSchema),
  // Total box yang harus dimasak pada tanggal ini (jumlah semua sesi).
  boxes: z.number().int().nonnegative(),
  sessions: z.array(ChefRecapSessionSchema),
  notes: z.array(ChefRecapNoteSchema),
  totalOrderDays: z.number().int().nonnegative(),
});

export type ChefRecapResponse = z.infer<typeof ChefRecapResponseSchema>;
export type ChefRecapSession = z.infer<typeof ChefRecapSessionSchema>;

// Param POST /chef/days/:id/ready.
export const ChefDayReadyParamSchema = z.object({
  id: z.string().min(1, { message: 'ID order day wajib diisi' }),
});

export type ChefDayReadyParam = z.infer<typeof ChefDayReadyParamSchema>;

export const ChefDayReadyResponseSchema = z.object({
  id: z.string(),
  dayOfWeek: z.number().int().min(1).max(7),
  status: z.enum(['READY']),
});

export type ChefDayReadyResponse = z.infer<typeof ChefDayReadyResponseSchema>;

// Param + respons POST /chef/days/:id/start (SCHEDULED -> IN_PRODUCTION).
export const ChefDayStartParamSchema = ChefDayReadyParamSchema;

export type ChefDayStartParam = z.infer<typeof ChefDayStartParamSchema>;

export const ChefDayStartResponseSchema = z.object({
  id: z.string(),
  dayOfWeek: z.number().int().min(1).max(7),
  status: z.enum(['IN_PRODUCTION']),
});

export type ChefDayStartResponse = z.infer<typeof ChefDayStartResponseSchema>;
