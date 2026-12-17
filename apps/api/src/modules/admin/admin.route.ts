// Operational Admin endpoints (P10 Admin — PRD A-03, A-04, A-09, A-10).
// - GET /admin/overview
// - GET /admin/orders
// - GET /admin/users, POST /admin/users, PATCH /admin/users/:id
// - GET /admin/audit-logs
import { createRoute, z } from '@hono/zod-openapi';
import {
  AdminAuditLogItemSchema,
  AdminAuditLogsQuerySchema,
  AdminDeleteOrderResponseSchema,
  AdminOrderItemSchema,
  AdminOrdersQuerySchema,
  AdminOverviewQuerySchema,
  AdminOverviewResponseSchema,
  AdminUserCreateBodySchema,
  AdminUserItemSchema,
  AdminUsersQuerySchema,
  AdminUserUpdateBodySchema,
} from '@lokala/shared';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import {
  createAdminUser,
  deleteCancelledAdminOrder,
  getAdminOverview,
  listAdminAuditLogs,
  listAdminOrders,
  listAdminUsers,
  updateAdminUser,
} from './admin.service';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const UserIdParamSchema = z.object({
  id: z.string().min(1),
});

const getAdminOverviewRoute = createRoute({
  method: 'get',
  path: '/admin/overview',
  tags: ['Admin'],
  summary: 'Ringkasan dashboard dan laporan operasional harian/mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    query: AdminOverviewQuerySchema,
  },
  responses: {
    200: {
      description: 'Ringkasan metrik pesanan, pendapatan, ongkir, refund, dan kesiapan dapur',
      content: {
        'application/json': {
          schema: AdminOverviewResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Parameter tanggal tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(getAdminOverviewRoute, async (c) => {
  const { date } = c.req.valid('query');
  const overview = await getAdminOverview(date);
  return c.json(AdminOverviewResponseSchema.parse(overview), 200);
});

const getAdminOrdersRoute = createRoute({
  method: 'get',
  path: '/admin/orders',
  tags: ['Admin'],
  summary: 'Daftar semua pesanan pelanggan beserta jarak dari dapur dan status bayar (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    query: AdminOrdersQuerySchema,
  },
  responses: {
    200: {
      description: 'Daftar pesanan seluruh pelanggan sesuai filter',
      content: {
        'application/json': {
          schema: z.array(AdminOrderItemSchema),
        },
      },
    },
    400: jsonErrorResponse('Parameter filter tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(getAdminOrdersRoute, async (c) => {
  const query = c.req.valid('query');
  const orders = await listAdminOrders(query);
  return c.json(z.array(AdminOrderItemSchema).parse(orders), 200);
});

const deleteAdminOrderRoute = createRoute({
  method: 'delete',
  path: '/admin/orders/{id}',
  tags: ['Admin'],
  summary: 'Hapus permanen pesanan yang sudah dibatalkan atau kedaluwarsa (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    200: {
      description: 'Pesanan berhasil dihapus',
      content: {
        'application/json': {
          schema: AdminDeleteOrderResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Hanya pesanan dibatalkan atau kedaluwarsa yang dapat dihapus'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(deleteAdminOrderRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: adminId } = c.get('user');

  try {
    const deleted = await deleteCancelledAdminOrder({ adminId, orderId });
    return c.json(AdminDeleteOrderResponseSchema.parse(deleted), 200);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (code === 'ORDER_NOT_DELETABLE') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Hanya pesanan berstatus dibatalkan atau kedaluwarsa yang dapat dihapus',
          },
        },
        409,
      );
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  }
});

const listAdminUsersRoute = createRoute({
  method: 'get',
  path: '/admin/users',
  tags: ['Admin'],
  summary: 'Daftar semua akun pengguna lintas peran (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    query: AdminUsersQuerySchema,
  },
  responses: {
    200: {
      description: 'Daftar akun pengguna tanpa field rahasia',
      content: {
        'application/json': {
          schema: z.array(AdminUserItemSchema),
        },
      },
    },
    400: jsonErrorResponse('Parameter filter tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(listAdminUsersRoute, async (c) => {
  const query = c.req.valid('query');
  const users = await listAdminUsers(query);
  return c.json(z.array(AdminUserItemSchema).parse(users), 200);
});

const createAdminUserRoute = createRoute({
  method: 'post',
  path: '/admin/users',
  tags: ['Admin'],
  summary: 'Buat akun pengguna baru untuk peran apa pun (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminUserCreateBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Akun pengguna berhasil dibuat',
      content: {
        'application/json': {
          schema: AdminUserItemSchema,
        },
      },
    },
    400: jsonErrorResponse('Input akun tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    409: jsonErrorResponse('Email sudah terdaftar'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(createAdminUserRoute, async (c) => {
  const { id: adminId } = c.get('user');
  const input = c.req.valid('json');

  try {
    const created = await createAdminUser({ adminId, input });
    return c.json(AdminUserItemSchema.parse(created), 201);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'EMAIL_ALREADY_EXISTS') {
      return c.json({ error: { code: 'CONFLICT', message: 'Email sudah terdaftar' } }, 409);
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  }
});

const updateAdminUserRoute = createRoute({
  method: 'patch',
  path: '/admin/users/{id}',
  tags: ['Admin'],
  summary: 'Aktif/nonaktifkan akun, ubah peran, atau reset password pengguna (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: UserIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminUserUpdateBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Akun pengguna berhasil diperbarui',
      content: {
        'application/json': {
          schema: AdminUserItemSchema,
        },
      },
    },
    400: jsonErrorResponse('Input perubahan akun tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Akun pengguna tidak ditemukan'),
    409: jsonErrorResponse('Admin tidak boleh menonaktifkan atau menurunkan peran diri sendiri'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(updateAdminUserRoute, async (c) => {
  const { id: targetUserId } = c.req.valid('param');
  const { id: adminId } = c.get('user');
  const input = c.req.valid('json');

  try {
    const updated = await updateAdminUser({ adminId, targetUserId, input });
    return c.json(AdminUserItemSchema.parse(updated), 200);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'USER_NOT_FOUND') {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Akun pengguna tidak ditemukan' } },
        404,
      );
    }
    if (code === 'CANNOT_DEACTIVATE_SELF') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Admin tidak dapat menonaktifkan akunnya sendiri' } },
        409,
      );
    }
    if (code === 'CANNOT_DEMOTE_SELF') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Admin tidak dapat menurunkan peran akunnya sendiri',
          },
        },
        409,
      );
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  }
});

const listAdminAuditLogsRoute = createRoute({
  method: 'get',
  path: '/admin/audit-logs',
  tags: ['Admin'],
  summary: 'Daftar riwayat audit log aksi admin (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    query: AdminAuditLogsQuerySchema,
  },
  responses: {
    200: {
      description: 'Daftar riwayat audit log terbaru',
      content: {
        'application/json': {
          schema: z.array(AdminAuditLogItemSchema),
        },
      },
    },
    400: jsonErrorResponse('Parameter filter audit log tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(listAdminAuditLogsRoute, async (c) => {
  const query = c.req.valid('query');
  const logs = await listAdminAuditLogs(query);
  return c.json(z.array(AdminAuditLogItemSchema).parse(logs), 200);
});

export default app;
export { app };
