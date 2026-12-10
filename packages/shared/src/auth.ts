// Auth Zod schemas (M2).
// Source of truth for roles: docs/PRD.md §3, docs/PERMISSIONS.md.
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

export const RoleEnum = z.enum(['ADMIN', 'CHEF', 'COURIER', 'USER']);
export const GenderEnum = z.enum(['MALE', 'FEMALE']);

const PHONE_ID_REGEX = /^(?:\+62|08)[0-9]{8,13}$/;
const BIRTH_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidPastCalendarDate(value: string): boolean {
  if (!BIRTH_DATE_REGEX.test(value)) return false;
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y < 1900) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return false;
  }
  const todayUtc = new Date();
  const todayDate = Date.UTC(
    todayUtc.getUTCFullYear(),
    todayUtc.getUTCMonth(),
    todayUtc.getUTCDate(),
  );
  return dt.getTime() <= todayDate;
}

export const AuthRegisterSchema = z.object({
  email: z.string().email({ message: 'Email tidak valid' }),
  password: z
    .string()
    .min(8, { message: 'Password minimal 8 karakter' })
    .max(128, { message: 'Password terlalu panjang' }),
});

export const AuthLoginSchema = z.object({
  email: z.string().email({ message: 'Email tidak valid' }),
  password: z.string().min(1, { message: 'Password wajib diisi' }),
});

export const AuthGoogleSchema = z.object({
  idToken: z.string().min(1, { message: 'Token Google wajib diisi' }),
});

export const UserProfileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { message: 'Nama minimal 2 karakter' })
    .max(100, { message: 'Nama maksimal 100 karakter' }),
  birthDate: z
    .string()
    .regex(BIRTH_DATE_REGEX, { message: 'Format tanggal lahir harus YYYY-MM-DD' })
    .refine(isValidPastCalendarDate, {
      message: 'Tanggal lahir tidak valid atau melebihi hari ini',
    }),
  gender: GenderEnum,
  phone: z
    .string()
    .trim()
    .regex(PHONE_ID_REGEX, {
      message: 'Nomor telepon harus diawali 08 atau +62 (10-15 digit)',
    }),
});

export const AuthRefreshSchema = z.object({
  refreshToken: z.string().min(1, { message: 'Refresh token wajib diisi' }),
});

export const AuthLogoutSchema = z.object({
  refreshToken: z.string().min(1, { message: 'Refresh token wajib diisi' }),
});

export const TokenResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  accessTokenExpiresIn: z.number(), // seconds
});

export const UserResponseSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  role: RoleEnum,
  isActive: z.boolean(),
  createdAt: z.string(),
  name: z.string().nullable().optional(),
  birthDate: z.string().nullable().optional(),
  gender: GenderEnum.nullable().optional(),
  phone: z.string().nullable().optional(),
  profileCompleted: z.boolean().optional(),
  hasAddress: z.boolean().optional(),
});

export type Gender = z.infer<typeof GenderEnum>;
export type Role = z.infer<typeof RoleEnum>;
export type AuthRegisterInput = z.infer<typeof AuthRegisterSchema>;
export type AuthLoginInput = z.infer<typeof AuthLoginSchema>;
export type AuthGoogleInput = z.infer<typeof AuthGoogleSchema>;
export type UserProfileUpdateInput = z.infer<typeof UserProfileUpdateSchema>;
export type AuthRefreshInput = z.infer<typeof AuthRefreshSchema>;
export type AuthLogoutInput = z.infer<typeof AuthLogoutSchema>;
export type TokenResponse = z.infer<typeof TokenResponseSchema>;
export type UserResponse = z.infer<typeof UserResponseSchema>;
