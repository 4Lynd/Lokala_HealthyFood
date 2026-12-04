// Auth Zod schemas (M2).
// Source of truth for roles: docs/PRD.md §3, docs/PERMISSIONS.md.
// All monetary values are integer rupiah; times are UTC.
import { z } from 'zod';

export const RoleEnum = z.enum(['ADMIN', 'CHEF', 'COURIER', 'USER']);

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
});

export type Role = z.infer<typeof RoleEnum>;
export type AuthRegisterInput = z.infer<typeof AuthRegisterSchema>;
export type AuthLoginInput = z.infer<typeof AuthLoginSchema>;
export type AuthRefreshInput = z.infer<typeof AuthRefreshSchema>;
export type AuthLogoutInput = z.infer<typeof AuthLogoutSchema>;
export type TokenResponse = z.infer<typeof TokenResponseSchema>;
export type UserResponse = z.infer<typeof UserResponseSchema>;
