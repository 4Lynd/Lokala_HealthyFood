// Package Zod schemas (M3).
// Source of truth: docs/PRD.md A-01 (CRUD paket), A-02 (publish/unpublish),
// docs/PERMISSIONS.md (weekly_packages CRUD by ADMIN, read published by USER).
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

export const MealSlotSchema = z.enum(['LUNCH', 'DINNER'], {
  required_error: 'Sesi makan wajib dipilih (LUNCH atau DINNER)',
  invalid_type_error: 'Sesi makan harus LUNCH atau DINNER',
});
export type MealSlot = z.infer<typeof MealSlotSchema>;

const PackageItemBaseSchema = z.object({
  menuItemName: z.string().min(1, { message: 'Nama item menu wajib diisi' }),
  itemPrice: z
    .number()
    .int({ message: 'Harga harus bilangan bulat' })
    .nonnegative({ message: 'Harga tidak boleh negatif' })
    .refine((val) => val <= 1_000_000_000, {
      message: 'Harga terlalu besar (maks 1 miliar rupiah)',
    })
    .optional()
    .default(0),
});

const PackageDayBaseSchema = z.object({
  dayOfWeek: z
    .number()
    .int({ message: 'Hari harus bilangan bulat' })
    .min(1, { message: 'Hari minimal 1 (Senin)' })
    .max(6, { message: 'Hari maksimal 6 (Sabtu)' }),
  mealSlot: MealSlotSchema.default('LUNCH'),
  price: z
    .number()
    .int({ message: 'Harga sesi harus bilangan bulat' })
    .nonnegative({ message: 'Harga sesi tidak boleh negatif' })
    .refine((val) => val <= 1_000_000_000, {
      message: 'Harga sesi terlalu besar (maks 1 miliar rupiah)',
    })
    .optional()
    .default(0),
  menuName: z.string().min(1, { message: 'Nama menu harian wajib diisi' }),
  description: z.string().optional().nullable(),
  dailyQuota: z
    .number()
    .int()
    .positive()
    .optional()
    .nullable(),
  packageItems: z.array(PackageItemBaseSchema).min(1, {
    message: 'Minimal satu item menu per hari',
  }),
});

export const WeeklyPackageCreateSchema = z.object({
  name: z.string().min(1, { message: 'Nama paket wajib diisi' }).max(255),
  description: z.string().optional().nullable(),
  price: z
    .number()
    .int({ message: 'Harga paket harus bilangan bulat' })
    .positive({ message: 'Harga paket harus lebih dari 0' })
    .refine((val) => val <= 1_000_000_000, {
      message: 'Harga paket terlalu besar (maks 1 miliar rupiah)',
    }),
  isPublished: z.boolean().optional(),
  weekStart: z.string().datetime({ message: 'Tanggal awal minggu tidak valid' }),
  weekEnd: z.string().datetime({ message: 'Tanggal akhir minggu tidak valid' }),
  deliveryDays: z
    .number()
    .int()
    .min(1)
    .max(6)
    .optional()
    .default(6),
  packageDays: z.array(PackageDayBaseSchema).min(1, {
    message: 'Minimal satu hari dalam paket',
  }),
});

export const WeeklyPackageUpdateSchema = WeeklyPackageCreateSchema.partial();

export const PackageResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.number(),
  imagePath: z.string().nullable(),
  isPublished: z.boolean(),
  weekStart: z.string(),
  weekEnd: z.string(),
  deliveryDays: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const PublicMenuTodayDishSchema = z.object({
  menuName: z.string(),
  description: z.string().nullable(),
  imagePath: z.string().nullable(),
  pricePerBox: z.number().int(),
  items: z.array(z.string()),
});

export const PublicWeeklyDaySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(6),
  lunchMenu: z.string().nullable(),
  dinnerMenu: z.string().nullable(),
});

export const PublicMenuTodayResponseSchema = z.object({
  packageId: z.string().nullable(),
  packageName: z.string().nullable(),
  todayDayOfWeek: z.number().int().min(1).max(6),
  lunch: PublicMenuTodayDishSchema.nullable(),
  dinner: PublicMenuTodayDishSchema.nullable(),
  weeklyDays: z.array(PublicWeeklyDaySchema),
});

export type WeeklyPackageCreateInput = z.infer<
  typeof WeeklyPackageCreateSchema
>;
export type WeeklyPackageUpdateInput = z.infer<
  typeof WeeklyPackageUpdateSchema
>;
export type PackageItemInput = z.infer<typeof PackageItemBaseSchema>;
export type PackageDayInput = z.infer<typeof PackageDayBaseSchema>;
export type PackageResponse = z.infer<typeof PackageResponseSchema>;
export type PublicMenuTodayDish = z.infer<typeof PublicMenuTodayDishSchema>;
export type PublicWeeklyDay = z.infer<typeof PublicWeeklyDaySchema>;
export type PublicMenuTodayResponse = z.infer<
  typeof PublicMenuTodayResponseSchema
>;