// Refund routes (M6 + OpenAPI Admin).
// POST /orders/:id/days/:dayId/cancel (USER)
// GET /admin/refunds  +  PATCH /admin/refunds (ADMIN)
// Source of truth: docs/PRD.md §7 (refund), skill refund-flow.
import { createRoute, z } from '@hono/zod-openapi';
import {
  CancelDayRequestSchema,
  MealSlotSchema,
  OrderDayStatusEnum,
  OrderStatusEnum,
  RefundActionEnum,
  RefundActionSchema,
  RefundResponseSchema,
  RefundStatusEnum,
} from '@lokala/shared';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import {
  listRefunds,
  processRefund,
  requestCancelDay,
  sanitizeReason,
} from '../../lib/refund-service';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

export const AdminRefundActionBodySchema = RefundActionSchema.superRefine((val, ctx) => {
  if (val.action === 'REJECT' && !sanitizeReason(val.rejectionReason)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['rejectionReason'],
      message: 'Alasan penolakan wajib diisi',
    });
  }
  if (val.action === 'PROCESS' && (!val.referenceNumber || val.referenceNumber.trim().length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['referenceNumber'],
      message: 'Nomor referensi wajib diisi untuk proses manual',
    });
  }
});

const RefundActorSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['ADMIN', 'CHEF', 'COURIER', 'USER']),
});

export const AdminRefundListItemSchema = z.object({
  id: z.string(),
  status: RefundStatusEnum,
  amount: z.number().int(),
  reason: z.string().nullable(),
  rfdNo: z.string().nullable(),
  gatewayRef: z.string().nullable(),
  processedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  orderDay: z.object({
    id: z.string(),
    dayOfWeek: z.number().int(),
    mealSlot: MealSlotSchema,
    quantity: z.number().int(),
    status: OrderDayStatusEnum,
    order: z.object({
      id: z.string(),
      userId: z.string(),
      status: OrderStatusEnum,
      weekStart: z.string().datetime(),
    }),
  }),
  user: RefundActorSummarySchema,
  admin: RefundActorSummarySchema.nullable(),
});

export const AdminRefundActionResponseSchema = z.object({
  id: z.string(),
  status: RefundStatusEnum,
  action: RefundActionEnum,
  rfdNo: z.string().nullable().optional(),
  paymentStatus: z
    .enum(['PENDING', 'PAID', 'EXPIRED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'])
    .optional(),
});

function toRefundResponse(refund: {
  id: string;
  status: z.infer<typeof RefundStatusEnum>;
  amount: number;
  rfdNo: string | null;
  gatewayRef: string | null;
  processedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: refund.id,
    status: refund.status,
    amount: refund.amount,
    rfdNo: refund.rfdNo,
    gatewayRef: refund.gatewayRef,
    processedAt: refund.processedAt ? refund.processedAt.toISOString() : null,
    createdAt: refund.createdAt.toISOString(),
  };
}

type ListedRefund = Awaited<ReturnType<typeof listRefunds>>[number];

function toRefundListItem(refund: ListedRefund) {
  return AdminRefundListItemSchema.parse({
    id: refund.id,
    status: refund.status,
    amount: refund.amount,
    reason: refund.reason,
    rfdNo: refund.rfdNo,
    gatewayRef: refund.gatewayRef,
    processedAt: refund.processedAt ? refund.processedAt.toISOString() : null,
    createdAt: refund.createdAt.toISOString(),
    orderDay: {
      id: refund.orderDay.id,
      dayOfWeek: refund.orderDay.dayOfWeek,
      mealSlot: refund.orderDay.mealSlot,
      quantity: refund.orderDay.quantity,
      status: refund.orderDay.status,
      order: {
        id: refund.orderDay.order.id,
        userId: refund.orderDay.order.userId,
        status: refund.orderDay.order.status,
        weekStart: refund.orderDay.order.weekStart.toISOString(),
      },
    },
    user: refund.user,
    admin: refund.admin,
  });
}

const cancelDayRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/days/{dayId}/cancel',
  tags: ['Refunds'],
  summary: 'Ajukan pembatalan dan refund untuk satu hari/sesi pesanan (User)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: z.object({
      id: z.string().min(1),
      dayId: z.string().min(1),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: CancelDayRequestSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Pengajuan pembatalan berhasil dibuat',
      content: {
        'application/json': {
          schema: RefundResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid atau nominal refund tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan atau hari pesanan tidak ditemukan'),
    409: jsonErrorResponse(
      'Pesanan belum lunas, batas waktu lewat, tidak memenuhi syarat, atau sudah diajukan',
    ),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

// ---- POST /api/v1/orders/:id/days/:dayId/cancel (USER: ajukan pembatalan per hari) ----
app.openapi(cancelDayRoute, async (c) => {
  const { id: orderId, dayId } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

  try {
    const refund = await requestCancelDay({
      orderId,
      dayId,
      userId,
      reason: input.reason ?? null,
    });
    return c.json(RefundResponseSchema.parse(toRefundResponse(refund)), 201);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (
      code === 'ORDER_NOT_FOUND' ||
      code === 'ORDER_NOT_OWNED' ||
      code === 'ORDER_DAY_NOT_FOUND'
    ) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Pesanan atau hari pesanan tidak ditemukan' } },
        404,
      );
    }
    if (code === 'ORDER_NOT_PAID' || code === 'PAYMENT_NOT_PAID') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Pesanan belum lunas, tidak dapat diajukan pembatalan',
          },
        },
        409,
      );
    }
    if (code === 'CANCELLATION_DEADLINE_PASSED') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Pembatalan ditolak: batas waktu pembatalan untuk sesi ini sudah lewat',
          },
        },
        409,
      );
    }
    if (code === 'ORDER_DAY_NOT_ELIGIBLE') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Hari pesanan tidak dapat dibatalkan (sudah dalam produksi atau selesai)',
          },
        },
        409,
      );
    }
    if (code === 'REFUND_ALREADY_EXISTS') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Pengajuan pembatalan untuk hari ini sudah ada' } },
        409,
      );
    }
    if (code === 'REFUND_EXCEEDS_PAID_AMOUNT') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Total refund melebihi dana yang dibayar' } },
        409,
      );
    }
    if (code === 'INVALID_AMOUNT') {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Nominal refund tidak valid' } },
        400,
      );
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  }
});

const adminListRefundsRoute = createRoute({
  method: 'get',
  path: '/admin/refunds',
  tags: ['Refunds'],
  summary: 'Daftar semua pengajuan pembatalan dan refund (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Daftar semua refund',
      content: {
        'application/json': {
          schema: z.array(AdminRefundListItemSchema),
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /api/v1/admin/refunds (ADMIN: daftar semua refund) ----
app.openapi(adminListRefundsRoute, async (c) => {
  const refunds = await listRefunds();
  return c.json(refunds.map(toRefundListItem), 200);
});

const adminProcessRefundRoute = createRoute({
  method: 'patch',
  path: '/admin/refunds',
  tags: ['Refunds'],
  summary: 'Setujui, tolak, atau proses pengembalian dana manual (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminRefundActionBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Status refund berhasil diperbarui',
      content: {
        'application/json': {
          schema: AdminRefundActionResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid, alasan tolak kosong, atau nomor referensi kosong'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Refund tidak ditemukan'),
    409: jsonErrorResponse('Status refund tidak sesuai atau total refund melebihi dana dibayar'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

// ---- PATCH /api/v1/admin/refunds (ADMIN: setujui / tolak / proses) ----
app.openapi(adminProcessRefundRoute, async (c) => {
  const { id: adminId } = c.get('user');
  const input = c.req.valid('json');

  try {
    const result = await processRefund({
      refundId: input.refundId,
      action: input.action,
      adminId,
      adminNote: input.adminNote ?? null,
      referenceNumber: input.referenceNumber ?? null,
      rejectionReason: input.rejectionReason ?? null,
    });

    const payload = AdminRefundActionResponseSchema.parse({
      id: result.refund.id,
      status: result.refund.status,
      action: result.action,
      ...(result.action === 'PROCESS'
        ? {
            rfdNo: result.rfdNo,
            paymentStatus: result.paymentStatus,
          }
        : {}),
    });

    return c.json(payload, 200);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'REFUND_NOT_FOUND') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Refund tidak ditemukan' } }, 404);
    }
    if (code === 'REFUND_NOT_REQUESTED' || code === 'REFUND_NOT_APPROVED') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Refund tidak dalam status yang sesuai untuk aksi ini',
          },
        },
        409,
      );
    }
    if (code === 'REFUND_EXCEEDS_PAID_AMOUNT') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Total refund melebihi dana yang dibayar' } },
        409,
      );
    }
    if (code === 'REJECTION_REASON_REQUIRED') {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Alasan penolakan wajib diisi' } },
        400,
      );
    }
    if (code === 'REFERENCE_NUMBER_REQUIRED') {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Nomor referensi wajib diisi untuk proses manual',
          },
        },
        400,
      );
    }
    if (code === 'INVALID_REFUND_ACTION' || code === 'PAYMENT_NOT_FOUND') {
      return c.json({ error: { code: 'CONFLICT', message: 'Aksi refund tidak valid' } }, 400);
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  }
});

export default app;
export { app };
