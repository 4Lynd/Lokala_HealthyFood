// Package Zod schemas (M3).
// Source of truth: docs/PRD.md A-01 (CRUD paket), A-02 (publish/unpublish),
// docs/PERMISSIONS.md (weekly_packages CRUD by ADMIN, read published by USER).
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

const PackageItemBaseSchema = z.object({
  menuItemName: z.string().min(1, { message: 'Nama item menu wajib diisi' }),
  itemPrice: z
    .number()
    .int({ message: 'Harga harus bilangan bulat' })
    .positive({ message: 'Harga harus lebih dari 0' })
    .refine((val) => val <= 1_000_000_000, {
      message: 'Harga terlalu besar (maks 1 miliar rupiah)',
    }),
});

const PackageDayBaseSchema = z.object({
  dayOfWeek: z
    .number()
    .int({ message: 'Hari harus bilangan bulat' })
    .min(1, { message: 'Hari minimal 1 (Senin)' })
    .max(7, { message: 'Hari maksimal 7 (Minggu)' }),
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
    .max(7)
    .optional()
    .default(7),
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
  isPublished: z.boolean(),
  weekStart: z.string(),
  weekEnd: z.string(),
  deliveryDays: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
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