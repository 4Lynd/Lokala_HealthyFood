// Chef recap & ready endpoints (M7).
// Source of truth: docs/PRD.md C-01..C-04, docs/PERMISSIONS.md.
// - GET /chef/recap?date= : jumlah per menu + daftar pesanan per sesi + catatan, hanya order PAID
//   dan order day bukan CANCELLED/CANCEL_PENDING. Tanpa alamat & tanpa data pembayaran.
// - POST /chef/days/:id/start : mulai produksi (SCHEDULED -> IN_PRODUCTION).
// - POST /chef/days/:id/ready : tandai order day selesai dimasak (SCHEDULED | IN_PRODUCTION -> READY).
import { createRoute } from '@hono/zod-openapi';
import {
  ChefRecapQuerySchema,
  ChefRecapResponseSchema,
  ChefDayReadyParamSchema,
  ChefDayReadyResponseSchema,
  ChefDayStartParamSchema,
  ChefDayStartResponseSchema,
  dateToDayOfWeek,
  orderDayDateString,
  type ChefRecapSession,
  type MealSlot,
} from '@lokala/shared';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

// ---- GET /chef/recap?date= (CHEF) ----
const getChefRecapRoute = createRoute({
  method: 'get',
  path: '/chef/recap',
  tags: ['Chef'],
  summary: 'Rekap harian chef per sesi (LUNCH/DINNER), hanya order PAID',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('CHEF')] as const,
  request: {
    query: ChefRecapQuerySchema,
  },
  responses: {
    200: {
      description: 'Rekap porsi menu, daftar sesi pelanggan, dan catatan untuk tanggal yang diminta',
      content: {
        'application/json': {
          schema: ChefRecapResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Parameter tanggal tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(getChefRecapRoute, async (c) => {
  const { date: queryDate } = c.req.valid('query');
  const targetDayOfWeek = dateToDayOfWeek(queryDate);

  const orderDays = await db.orderDay.findMany({
    where: {
      dayOfWeek: targetDayOfWeek,
      status: { notIn: ['CANCELLED', 'CANCEL_PENDING'] },
      order: { status: 'PAID' },
    },
    include: {
      singleMenu: { select: { name: true } },
      order: {
        include: {
          user: { select: { name: true } },
          weeklyPackage: {
            include: {
              packageDays: {
                where: { dayOfWeek: targetDayOfWeek },
                include: { packageItems: true },
              },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: 'asc' },
  });

  const itemCounts = new Map<string, number>();
  const notes: Array<{
    orderDayId: string;
    dayOfWeek: number;
    mealSlot: MealSlot;
    note: string | null;
  }> = [];
  const sessions: ChefRecapSession[] = [];
  let totalOrderDays = 0;
  let totalBoxes = 0;

  for (const od of orderDays) {
    // Hanya order day yang jatuh tepat pada tanggal query (zona Jakarta).
    if (orderDayDateString(od.order.weekStart, od.dayOfWeek) !== queryDate) continue;
    totalOrderDays += 1;
    totalBoxes += od.quantity;

    // Paket dicocokkan per (hari, sesi): menu LUNCH tidak boleh masuk DINNER.
    const pkgDay = od.order.weeklyPackage?.packageDays.find(
      (pd) => pd.dayOfWeek === od.dayOfWeek && pd.mealSlot === od.mealSlot,
    );
    const sessionItems: string[] = [];
    if (pkgDay) {
      for (const item of pkgDay.packageItems) {
        sessionItems.push(item.menuItemName);
        // Jumlah = porsi: item per box x jumlah box sesi ini.
        itemCounts.set(
          item.menuItemName,
          (itemCounts.get(item.menuItemName) ?? 0) + od.quantity,
        );
      }
    } else if (od.singleMenu) {
      sessionItems.push(od.singleMenu.name);
      itemCounts.set(
        od.singleMenu.name,
        (itemCounts.get(od.singleMenu.name) ?? 0) + od.quantity,
      );
    }

    sessions.push({
      orderDayId: od.id,
      dayOfWeek: od.dayOfWeek,
      mealSlot: od.mealSlot,
      status: od.status,
      customerName: od.order.user.name?.trim() || 'Pelanggan',
      packageName: od.order.weeklyPackage?.name ?? od.singleMenu?.name ?? 'Menu Sekali Pesan',
      quantity: od.quantity,
      items: sessionItems,
      note: od.note,
    });

    if (od.note && od.note.trim() !== '') {
      notes.push({
        orderDayId: od.id,
        dayOfWeek: od.dayOfWeek,
        mealSlot: od.mealSlot,
        note: od.note,
      });
    }
  }

  const items = Array.from(itemCounts.entries())
    .map(([menuItemName, jumlah]) => ({ menuItemName, jumlah }))
    .sort((a, b) => a.menuItemName.localeCompare(b.menuItemName));

  const response = {
    date: queryDate,
    dayOfWeek: targetDayOfWeek,
    items,
    boxes: totalBoxes,
    sessions,
    notes,
    totalOrderDays,
  };

  return c.json(ChefRecapResponseSchema.parse(response), 200);
});

// ---- POST /chef/days/:id/start (CHEF) ----
const startChefDayRoute = createRoute({
  method: 'post',
  path: '/chef/days/{id}/start',
  tags: ['Chef'],
  summary: 'Mulai produksi hari pesanan (SCHEDULED -> IN_PRODUCTION)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('CHEF')] as const,
  request: {
    params: ChefDayStartParamSchema,
  },
  responses: {
    200: {
      description: 'Status hari pesanan berubah menjadi IN_PRODUCTION',
      content: {
        'application/json': {
          schema: ChefDayStartResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Parameter tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Hari pesanan tidak ditemukan'),
    409: jsonErrorResponse('Status hari pesanan tidak valid untuk dimulai'),
  },
});

app.openapi(startChefDayRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: chefId } = c.get('user');

  const orderDay = await db.orderDay.findUnique({
    where: { id },
    include: { order: true },
  });
  if (!orderDay) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Hari pesanan tidak ditemukan' } }, 404);
  }

  if (orderDay.order.status !== 'PAID') {
    return c.json(
      { error: { code: 'FORBIDDEN', message: 'Hanya pesanan yang sudah lunas yang dapat diproduksi' } },
      403,
    );
  }

  const conflict = {
    error: {
      code: 'CONFLICT',
      message: 'Hari pesanan harus dalam status SCHEDULED untuk memulai produksi',
    },
  };
  if (orderDay.status !== 'SCHEDULED') {
    return c.json(conflict, 409);
  }

  // Conditional update: dua permintaan bersamaan, hanya satu yang mengubah baris.
  const started = await db.$transaction(async (tx) => {
    const result = await tx.orderDay.updateMany({
      where: { id, status: 'SCHEDULED' },
      data: { status: 'IN_PRODUCTION' },
    });
    if (result.count !== 1) {
      return false;
    }
    await tx.statusLog.create({
      data: {
        userId: chefId,
        entityType: 'OrderDay',
        entityId: id,
        oldStatus: 'SCHEDULED',
        newStatus: 'IN_PRODUCTION',
      },
    });
    return true;
  });
  if (!started) {
    return c.json(conflict, 409);
  }

  return c.json(
    ChefDayStartResponseSchema.parse({
      id,
      dayOfWeek: orderDay.dayOfWeek,
      status: 'IN_PRODUCTION',
    }),
    200,
  );
});

// ---- POST /chef/days/:id/ready (CHEF) ----
const readyChefDayRoute = createRoute({
  method: 'post',
  path: '/chef/days/{id}/ready',
  tags: ['Chef'],
  summary: 'Tandai pesanan selesai dimasak (SCHEDULED atau IN_PRODUCTION -> READY)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('CHEF')] as const,
  request: {
    params: ChefDayReadyParamSchema,
  },
  responses: {
    200: {
      description: 'Status hari pesanan berubah menjadi READY dan siap dikirim kurir',
      content: {
        'application/json': {
          schema: ChefDayReadyResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Parameter tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Hari pesanan tidak ditemukan'),
    409: jsonErrorResponse('Status hari pesanan tidak valid untuk ditandai selesai'),
  },
});

app.openapi(readyChefDayRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: chefId } = c.get('user');

  // Kepemilikan tidak dibutuhkan (chef global), tetapi jangan bocorkan keberadaan order day.
  const orderDay = await db.orderDay.findUnique({
    where: { id },
    include: { order: true },
  });
  if (!orderDay) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Hari pesanan tidak ditemukan' } }, 404);
  }

  // Hanya pesanan yang sudah lunas yang boleh diproses chef (C-04, tidak ada data pembayaran).
  if (orderDay.order.status !== 'PAID') {
    return c.json(
      { error: { code: 'FORBIDDEN', message: 'Hanya pesanan yang sudah lunas yang dapat ditandai selesai dimasak' } },
      403,
    );
  }

  // Chef dapat langsung menandai selesai dari SCHEDULED maupun IN_PRODUCTION -> READY.
  const conflict = {
    error: {
      code: 'CONFLICT',
      message: `Hari pesanan harus dalam status SCHEDULED atau IN_PRODUCTION sebelum ditandai READY (saat ini ${orderDay.status})`,
    },
  };
  if (orderDay.status !== 'SCHEDULED' && orderDay.status !== 'IN_PRODUCTION') {
    return c.json(conflict, 409);
  }

  const readyOk = await db.$transaction(async (tx) => {
    const result = await tx.orderDay.updateMany({
      where: { id, status: { in: ['SCHEDULED', 'IN_PRODUCTION'] } },
      data: { status: 'READY' },
    });
    if (result.count !== 1) {
      return false;
    }
    await tx.statusLog.create({
      data: {
        userId: chefId,
        entityType: 'OrderDay',
        entityId: id,
        oldStatus: orderDay.status,
        newStatus: 'READY',
      },
    });
    return true;
  });
  if (!readyOk) {
    return c.json(conflict, 409);
  }

  return c.json(
    ChefDayReadyResponseSchema.parse({
      id,
      dayOfWeek: orderDay.dayOfWeek,
      status: 'READY',
    }),
    200,
  );
});

export default app;
export { app };
