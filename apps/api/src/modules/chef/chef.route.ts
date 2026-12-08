// Chef recap & ready endpoints (M7).
// Source of truth: docs/PRD.md C-01..C-04, docs/PERMISSIONS.md.
// - GET /chef/recap?date= : jumlah per menu + daftar catatan, hanya order PAID
//   dan order day bukan CANCELLED. Tanpa data pembayaran.
// - POST /chef/days/:id/start : mulai produksi (SCHEDULED -> IN_PRODUCTION).
// - POST /chef/days/:id/ready : tandai order day selesai dimasak (IN_PRODUCTION -> READY).
import { Hono } from 'hono';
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
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';

const app = new Hono<{ Variables: AuthVariables }>();

app.onError((err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

// ---- GET /chef/recap?date= (CHEF) ----
app.get(
  '/chef/recap',
  requireAuth,
  requireRole('CHEF'),
  async (c) => {
    const dateQuery = c.req.query('date');
    const validation = ChefRecapQuerySchema.safeParse({ date: dateQuery });
    if (!validation.success) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.error.issues[0]?.message ?? 'Input tidak valid' } },
        400,
      );
    }
    const { date: queryDate } = validation.data;
    const targetDayOfWeek = dateToDayOfWeek(queryDate);

    const orderDays = await db.orderDay.findMany({
      where: {
        dayOfWeek: targetDayOfWeek,
        status: { notIn: ['CANCELLED', 'CANCEL_PENDING'] },
        order: { status: 'PAID' },
      },
      include: {
        order: {
          include: {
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
      const pkgDay = od.order.weeklyPackage.packageDays.find(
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
      }

      sessions.push({
        orderDayId: od.id,
        dayOfWeek: od.dayOfWeek,
        mealSlot: od.mealSlot,
        status: od.status,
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
  },
);

// ---- POST /chef/days/:id/start (CHEF) ----
app.post(
  '/chef/days/:id/start',
  requireAuth,
  requireRole('CHEF'),
  async (c) => {
    const paramValidation = ChefDayStartParamSchema.safeParse(c.req.param());
    if (!paramValidation.success) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: paramValidation.error.issues[0]?.message ?? 'Input tidak valid' } },
        400,
      );
    }
    const { id } = paramValidation.data;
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
  },
);

// ---- POST /chef/days/:id/ready (CHEF) ----
app.post(
  '/chef/days/:id/ready',
  requireAuth,
  requireRole('CHEF'),
  async (c) => {
    const paramValidation = ChefDayReadyParamSchema.safeParse(c.req.param());
    if (!paramValidation.success) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: paramValidation.error.issues[0]?.message ?? 'Input tidak valid' } },
        400,
      );
    }
    const { id } = paramValidation.data;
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

    // Transisi yang diizinkan: IN_PRODUCTION -> READY.
    if (orderDay.status !== 'IN_PRODUCTION') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: `Hari pesanan harus dalam status IN_PRODUCTION sebelum ditandai READY (saat ini ${orderDay.status})`,
          },
        },
        409,
      );
    }

    const updated = await db.$transaction(async (tx) => {
      const od = await tx.orderDay.update({
        where: { id },
        data: { status: 'READY' },
        select: { id: true, dayOfWeek: true, status: true },
      });
      await tx.statusLog.create({
        data: {
          userId: chefId,
          entityType: 'OrderDay',
          entityId: id,
          oldStatus: orderDay.status,
          newStatus: 'READY',
        },
      });
      return od;
    });

    return c.json(ChefDayReadyResponseSchema.parse(updated), 200);
  },
);

export default app;
export { app };

