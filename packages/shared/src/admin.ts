// Admin operational Zod schemas (P10 Admin — PRD A-03, A-04, A-09, A-10).
// All monetary values are integer rupiah; dates follow Asia/Jakarta (WIB) where specified.
import { z } from 'zod';
import { RoleEnum } from './auth';
import { OrderDayStatusEnum, OrderStatusEnum } from './orders';
import { MealSlotSchema } from './packages';
import {
  PaymentMethodEnum,
  PaymentProofSummarySchema,
  PaymentStatusSchema,
} from './payments';

export { PaymentStatusSchema };

// ---- A-09: Ringkasan Dashboard & Laporan Operasional (GET /admin/overview) ----
export const AdminOverviewQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal harus YYYY-MM-DD' })
    .optional(),
});

export type AdminOverviewQuery = z.infer<typeof AdminOverviewQuerySchema>;

export const AdminOverviewResponseSchema = z.object({
  date: z.string(),
  ordersByStatus: z.object({
    total: z.number().int().nonnegative(),
    paid: z.number().int().nonnegative(),
    pendingPayment: z.number().int().nonnegative(),
    expired: z.number().int().nonnegative(),
    cancelled: z.number().int().nonnegative(),
    draft: z.number().int().nonnegative(),
  }),
  financials: z.object({
    grossPaidRevenue: z.number().int().nonnegative(),
    totalDeliveryFeePaid: z.number().int().nonnegative(),
    totalRefundedAmount: z.number().int().nonnegative(),
    netRevenue: z.number().int().nonnegative(),
  }),
  todayBoxes: z.object({
    lunchStops: z.number().int().nonnegative(),
    lunchBoxes: z.number().int().nonnegative(),
    dinnerStops: z.number().int().nonnegative(),
    dinnerBoxes: z.number().int().nonnegative(),
    totalStops: z.number().int().nonnegative(),
    totalBoxes: z.number().int().nonnegative(),
  }),
  pendingRefundRequests: z.number().int().nonnegative(),
  approvedRefundsAwaitingProcess: z.number().int().nonnegative(),
  publishedPackagesCount: z.number().int().nonnegative(),
  activeCouriersCount: z.number().int().nonnegative(),
  readiness: z.object({
    depotConfigured: z.boolean(),
    depotName: z.string().nullable(),
    depotAddress: z.string().nullable(),
    depotInSurakarta: z.boolean(),
    freeDeliveryRadiusKm: z.number().int().nonnegative(),
    deliveryFeePerKm: z.number().int().nonnegative(),
    maxDeliveryRadiusKm: z.number().int().nonnegative().nullable(),
    deliveryFeeNeedsAttention: z.boolean(),
  }),
});

export type AdminOverviewResponse = z.infer<typeof AdminOverviewResponseSchema>;

// ---- A-04: Daftar Semua Pesanan (GET /admin/orders) ----
export const AdminOrderStatusGroupEnum = z.enum(['NEW', 'APPROVED', 'CANCELLED']);
export type AdminOrderStatusGroup = z.infer<typeof AdminOrderStatusGroupEnum>;

export const AdminOrdersQuerySchema = z.object({
  status: OrderStatusEnum.optional(),
  statusGroup: AdminOrderStatusGroupEnum.optional(),
  paymentStatus: PaymentStatusSchema.optional(),
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Format tanggal minggu harus YYYY-MM-DD' })
    .optional(),
  courierId: z.string().min(1).optional(),
  search: z.string().trim().max(120).optional(),
});

export type AdminOrdersQuery = z.infer<typeof AdminOrdersQuerySchema>;

export const AdminDeleteOrderResponseSchema = z.object({
  deleted: z.literal(true),
  id: z.string(),
});

export type AdminDeleteOrderResponse = z.infer<typeof AdminDeleteOrderResponseSchema>;

export const AdminOrderAddressSummarySchema = z.object({
  label: z.string(),
  street: z.string(),
  city: z.string(),
  postalCode: z.string(),
  note: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  distanceKm: z.number().nonnegative().nullable(),
});

export const AdminOrderDayItemSchema = z.object({
  id: z.string(),
  dayOfWeek: z.number().int(),
  date: z.string(),
  mealSlot: MealSlotSchema,
  quantity: z.number().int().positive(),
  status: OrderDayStatusEnum,
  dayPrice: z.number().int().nonnegative(),
  deliveryFee: z.number().int().nonnegative(),
  note: z.string().nullable(),
  courierId: z.string().nullable(),
  courierEmail: z.string().nullable(),
});

export const AdminOrderItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  customerEmail: z.string(),
  weeklyPackageId: z.string().nullable(),
  packageName: z.string(),
  status: OrderStatusEnum,
  totalAmount: z.number().int().nonnegative(),
  deliveryFee: z.number().int().nonnegative(),
  weekStart: z.string(),
  weekEnd: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  customerAddress: AdminOrderAddressSummarySchema.nullable(),
  payment: z
    .object({
      id: z.string(),
      method: PaymentMethodEnum,
      status: PaymentStatusSchema,
      amount: z.number().int().nonnegative(),
      uniqueCode: z.number().int().nullable(),
      payableAmount: z.number().int().nonnegative(),
      providerRef: z.string().nullable(),
      paidAt: z.string().nullable(),
      expiredAt: z.string().nullable(),
      hasProof: z.boolean(),
      proofImageUrl: z.string().nullable(),
      latestProof: PaymentProofSummarySchema.nullable(),
    })
    .nullable(),
  invoice: z
    .object({
      id: z.string(),
      invoiceNo: z.string(),
      amount: z.number().int().nonnegative(),
      issuedAt: z.string(),
    })
    .nullable(),
  orderDays: z.array(AdminOrderDayItemSchema),
});

export type AdminOrderItem = z.infer<typeof AdminOrderItemSchema>;

// ---- A-03: Kelola Akun Semua Peran (GET/POST /admin/users, PATCH /admin/users/:id) ----
export const AdminUsersQuerySchema = z.object({
  role: RoleEnum.optional(),
  isActive: z.enum(['true', 'false']).optional(),
});

export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>;

export const AdminUserItemSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  role: RoleEnum,
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AdminUserItem = z.infer<typeof AdminUserItemSchema>;

export const AdminUserCreateBodySchema = z.object({
  email: z
    .string({ required_error: 'Email wajib diisi' })
    .trim()
    .toLowerCase()
    .email({ message: 'Email tidak valid' }),
  password: z
    .string({ required_error: 'Password wajib diisi' })
    .min(8, { message: 'Password minimal 8 karakter' })
    .max(128, { message: 'Password terlalu panjang' }),
  role: RoleEnum,
});

export type AdminUserCreateInput = z.infer<typeof AdminUserCreateBodySchema>;

export const AdminUserUpdateBodySchema = z
  .object({
    role: RoleEnum.optional(),
    isActive: z.boolean().optional(),
    newPassword: z
      .string()
      .min(8, { message: 'Password baru minimal 8 karakter' })
      .max(128, { message: 'Password baru terlalu panjang' })
      .optional(),
  })
  .refine(
    (val) =>
      val.role !== undefined || val.isActive !== undefined || val.newPassword !== undefined,
    {
      message: 'Minimal satu perubahan (peran, status aktif, atau password baru) wajib diisi',
    },
  );

export type AdminUserUpdateInput = z.infer<typeof AdminUserUpdateBodySchema>;

// ---- A-10: Audit Log (GET /admin/audit-logs) ----
export const AdminAuditLogsQuerySchema = z.object({
  entityType: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce
    .number()
    .int({ message: 'Limit harus bilangan bulat' })
    .min(1, { message: 'Limit minimal 1' })
    .max(100, { message: 'Limit maksimal 100' })
    .optional()
    .default(50),
});

export type AdminAuditLogsQuery = z.infer<typeof AdminAuditLogsQuerySchema>;

export const AdminAuditLogItemSchema = z.object({
  id: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  userId: z.string().nullable(),
  actorEmail: z.string().nullable(),
  oldValues: z.unknown(),
  newValues: z.unknown(),
  createdAt: z.string(),
});

export type AdminAuditLogItem = z.infer<typeof AdminAuditLogItemSchema>;
