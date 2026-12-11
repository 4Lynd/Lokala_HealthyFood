// Single-order (a la carte) menu Zod schemas.
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

export const SingleMenuCreateSchema = z.object({
  name: z.string().trim().min(1, { message: 'Nama menu wajib diisi' }).max(255),
  description: z.string().max(1000).optional().nullable(),
  price: z
    .number({ invalid_type_error: 'Harga menu harus berupa angka' })
    .int({ message: 'Harga menu harus bilangan bulat' })
    .positive({ message: 'Harga menu harus lebih dari 0' })
    .refine((val) => val <= 1_000_000_000, {
      message: 'Harga menu terlalu besar (maks 1 miliar rupiah)',
    }),
  isPublished: z.boolean().optional().default(false),
});

export const SingleMenuUpdateSchema = SingleMenuCreateSchema.partial();

export const SingleMenuResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.number().int(),
  imagePath: z.string().nullable(),
  isPublished: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SingleMenuCreateInput = z.infer<typeof SingleMenuCreateSchema>;
export type SingleMenuUpdateInput = z.infer<typeof SingleMenuUpdateSchema>;
export type SingleMenuResponse = z.infer<typeof SingleMenuResponseSchema>;
