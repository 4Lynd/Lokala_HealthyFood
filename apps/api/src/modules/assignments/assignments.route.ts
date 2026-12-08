// Assignment endpoints (M8).
// Source of truth: docs/PRD.md §8 (zona + penugasan kurir), A-07.
// - POST /admin/assignments/generate : hasil pengelompokan otomatis per tanggal.
// - PATCH /admin/assignments/:id : edit manual penugasan.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  AssignmentGenerateBodySchema,
  AssignmentPatchBodySchema,
  AssignmentGenerateResponseSchema,
  AssignmentPatchResponseSchema,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { clusterByCapacity } from '@lokala/routing';
import type { RoutingPoint } from '@lokala/routing';

const app = new Hono<{ Variables: AuthVariables }>();

app.onError((err, c) => {
  return c.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
    500,
  );
});

function validateBody<T>(
  schema: z.ZodType<T>,
  body: unknown,
): { ok: true; data: T } | { ok: false; message: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return {
      ok: false,
      message: result.error.issues[0]?.message ?? 'Input tidak valid',
    };
  }
  return { ok: true, data: result.data };
}

async function parseJson(c: { req: { json: () => unknown } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

// ---- Helper: tanggal kalender (YYYY-MM-DD, Asia/Jakarta) dari order day ----
// Sama dengan chef.route.ts: weekStart (UTC) + dayOfWeek, zona Asia/Jakarta.
const WD_SHORT_TO_DOW: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const jakartaDateParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
});

function orderDayDateString(weekStart: Date, dayOfWeek: number): string {
  const wsParts = jakartaDateParts.formatToParts(weekStart);
  const get = (type: string) => Number(wsParts.find((p) => p.type === type)?.value);
  const wsYear = get('year');
  const wsMonth = get('month');
  const wsDay = get('day');
  const wsWd = wsParts.find((p) => p.type === 'weekday')?.value;
  const wsDayOfWeek = WD_SHORT_TO_DOW[wsWd ?? ''];
  let add = dayOfWeek - wsDayOfWeek;
  if (add < 0) add += 7;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const target = new Date(
    Date.UTC(wsYear, wsMonth - 1, wsDay, 12, 0, 0) + add * MS_PER_DAY,
  );
  const tp = jakartaDateParts.formatToParts(target);
  const ty = Number(tp.find((p) => p.type === 'year')?.value);
  const tm = Number(tp.find((p) => p.type === 'month')?.value);
  const td = Number(tp.find((p) => p.type === 'day')?.value);
  return `${String(ty).padStart(4, '0')}-${String(tm).padStart(2, '0')}-${String(td).padStart(2, '0')}`;
}

// ---- Ambil setting penting (depot, sektor, kapasitas) ----
async function getSettingValues() {
  const settings = await db.setting.findMany({
    where: { key: { in: ['depot', 'zone_sector_count', 'default_courier_capacity'] } },
  });
  const values: Record<string, unknown> = {};
  for (const s of settings) {
    values[s.key] = s.value;
  }
  return values;
}

// ---- POST /admin/assignments/generate ----
app.post(
  '/admin/assignments/generate',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const body = await parseJson(c);
    const validation = validateBody(AssignmentGenerateBodySchema, body);
    if (!validation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.message } },
        400,
      );
    }
    const { date: queryDate } = validation.data;
    const { id: adminId } = c.get('user');

    const settings = await getSettingValues();
    const depotValue = settings['depot'];
    const capacityValue = settings['default_courier_capacity'];

    if (
      !depotValue ||
      typeof depotValue !== 'object' ||
      Array.isArray(depotValue)
    ) {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Setting depot belum diatur',
          },
        },
        400,
      );
    }
    const depotLat = (depotValue as { latitude?: number }).latitude;
    const depotLng = (depotValue as { longitude?: number }).longitude;
    if (typeof depotLat !== 'number' || typeof depotLng !== 'number') {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Setting depot belum lengkap (latitude/longitude)',
          },
        },
        400,
      );
    }

    const capacity =
      typeof capacityValue === 'number' && capacityValue >= 1
        ? capacityValue
        : 20;

    const orderDays = await db.orderDay.findMany({
      where: {
        status: { in: ['SCHEDULED', 'IN_PRODUCTION', 'READY'] },
        order: { status: 'PAID' },
      },
      include: {
        order: {
          include: {
            user: {
              include: {
                addresses: true,
              },
            },
          },
        },
      },
      orderBy: { updatedAt: 'asc' },
    });

    type EligiblePoint = {
      orderDayId: string;
      orderId: string;
      dayOfWeek: number;
      userId: string;
      lat: number;
      lng: number;
    };
    type UnassignableItem = {
      orderDayId: string;
      orderId: string;
      dayOfWeek: number;
      reason: string;
    };

    const eligible: EligiblePoint[] = [];
    const unassignable: UnassignableItem[] = [];

    for (const od of orderDays) {
      const dayDate = orderDayDateString(od.order.weekStart, od.dayOfWeek);
      if (dayDate !== queryDate) continue;

      const defaultAddress = od.order.user.addresses.find((a) => a.isDefault);
      if (
        !defaultAddress ||
        typeof defaultAddress.latitude !== 'number' ||
        typeof defaultAddress.longitude !== 'number'
      ) {
        unassignable.push({
          orderDayId: od.id,
          orderId: od.orderId,
          dayOfWeek: od.dayOfWeek,
          reason: 'Alamat default atau koordinat belum tersedia',
        });
        continue;
      }

      eligible.push({
        orderDayId: od.id,
        orderId: od.orderId,
        dayOfWeek: od.dayOfWeek,
        userId: od.order.userId,
        lat: defaultAddress.latitude,
        lng: defaultAddress.longitude,
      });
    }

    const couriers = await db.user.findMany({
      where: { role: 'COURIER', isActive: true },
      orderBy: { createdAt: 'asc' },
    });

    const points: RoutingPoint[] = eligible.map((e) => ({
      id: e.orderDayId,
      lat: e.lat,
      lng: e.lng,
    }));

    const depot: RoutingPoint = { id: 'depot', lat: depotLat, lng: depotLng };
    const clusters = clusterByCapacity({ depot, points, capacity });

    const eligibleById = new Map<string, EligiblePoint>();
    for (const e of eligible) {
      eligibleById.set(e.orderDayId, e);
    }

    const createdAssignments: Array<{
      id: string;
      orderDayId: string;
      courierId: string;
    }> = [];

    let courierIndex = 0;

    await db.$transaction(async (tx) => {
      for (const cluster of clusters) {
        if (cluster.points.length === 0) continue;
        const courier = couriers[courierIndex % couriers.length];
        courierIndex += 1;

        for (const point of cluster.points) {
          const data = eligibleById.get(point.id);
          if (!data) continue;

          const existing = await tx.courierAssignment.findFirst({
            where: { orderId: data.orderId },
          });

          if (existing) {
            if (existing.isManual) {
              createdAssignments.push({
                id: existing.id,
                orderDayId: data.orderDayId,
                courierId: existing.courierId,
              });
              continue;
            }
            await tx.courierAssignment.delete({ where: { id: existing.id } });
          }

          const created = await tx.courierAssignment.create({
            data: {
              orderId: data.orderId,
              courierId: courier.id,
              assignedBy: adminId,
              isManual: false,
            },
          });

          await tx.auditLog.create({
            data: {
              userId: adminId,
              action: 'ASSIGNMENT_CREATE',
              entityType: 'CourierAssignment',
              entityId: created.id,
              newValues: {
                courierId: courier.id,
                orderDayId: data.orderDayId,
              },
            },
          });

          createdAssignments.push({
            id: created.id,
            orderDayId: data.orderDayId,
            courierId: courier.id,
          });
        }
      }
    });

    // Ambil detail courier untuk respons
    const assignmentDetails = await db.courierAssignment.findMany({
      where: { id: { in: createdAssignments.map((a) => a.id) } },
      include: { courier: true },
    });

    const assignments = createdAssignments.map((a) => {
      const detail = assignmentDetails.find((d) => d.id === a.id);
      const eligibleData = eligibleById.get(a.orderDayId);
      return {
        id: a.id,
        orderId: eligibleData ? eligibleData.orderId : '',
        orderDayId: a.orderDayId,
        courierId: a.courierId,
        courierEmail: detail?.courier.email ?? null,
        dayOfWeek: eligibleData ? eligibleData.dayOfWeek : 0,
        status: '',
        isManual: detail ? detail.isManual : false,
        unassignable: false,
        reason: null,
      };
    });

    // Isi status order day
    for (const item of assignments) {
      const od = await db.orderDay.findUnique({
        where: { id: item.orderDayId },
        select: { status: true },
      });
      if (od) item.status = od.status;
    }

    const response = {
      date: queryDate,
      totalAssignable: eligible.length,
      totalUnassignable: unassignable.length,
      assignments: [
        ...assignments,
        ...unassignable.map((u) => ({
          id: '',
          orderId: u.orderId,
          orderDayId: u.orderDayId,
          courierId: '',
          courierEmail: null,
          dayOfWeek: u.dayOfWeek,
          status: '',
          isManual: false,
          unassignable: true,
          reason: u.reason,
        })),
      ],
    };

    return c.json(AssignmentGenerateResponseSchema.parse(response), 200);
  },
);

// ---- PATCH /admin/assignments/:id ----
app.patch(
  '/admin/assignments/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const paramValidation = validateBody(
      z.object({ id: z.string().min(1) }),
      c.req.param(),
    );
    if (!paramValidation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: paramValidation.message } },
        400,
      );
    }
    const { id } = paramValidation.data;

    const body = await parseJson(c);
    const bodyValidation = validateBody(AssignmentPatchBodySchema, body);
    if (!bodyValidation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: bodyValidation.message } },
        400,
      );
    }
    const { courierId, stopOrder } = bodyValidation.data;
    const { id: adminId } = c.get('user');

    const assignment = await db.courierAssignment.findUnique({
      where: { id },
      include: {
        order: {
          include: { orderDays: true },
        },
        courier: true,
      },
    });
    if (!assignment) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Penugasan tidak ditemukan' } },
        404,
      );
    }

    // Validasi kapasitas kalau pindah kurir
    if (
      courierId !== undefined &&
      courierId !== null &&
      courierId !== assignment.courierId
    ) {
      const targetCourier = await db.user.findUnique({
        where: { id: courierId },
      });
      if (!targetCourier || targetCourier.role !== 'COURIER' || !targetCourier.isActive) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Kurir tujuan harus berperan COURIER dan aktif',
            },
          },
          400,
        );
      }

      const orderDays = assignment.order.orderDays;
      let targetDate: string | null = null;
      if (orderDays.length > 0) {
        const od = orderDays[0];
        targetDate = orderDayDateString(assignment.order.weekStart, od.dayOfWeek);
      }

      let sameDateAssignments = 0;
      if (targetDate) {
        const targetAssignments = await db.courierAssignment.findMany({
          where: { courierId: courierId },
          include: { order: { include: { orderDays: true } } },
        });
        for (const ta of targetAssignments) {
          for (const taOd of ta.order.orderDays) {
            const taDate = orderDayDateString(ta.order.weekStart, taOd.dayOfWeek);
            if (taDate === targetDate) {
              sameDateAssignments += 1;
            }
          }
        }
      }

      const settings = await getSettingValues();
      const capacityValue = settings['default_courier_capacity'];
      const capacity =
        typeof capacityValue === 'number' && capacityValue >= 1
          ? capacityValue
          : 20;

      if (sameDateAssignments + 1 > capacity) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: `Kapasitas kurir terlampaui (maksimal ${capacity} paket per tanggal)`,
            },
          },
          400,
        );
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const u = await tx.courierAssignment.update({
        where: { id },
        data: {
          ...(courierId !== undefined && courierId !== null
            ? { courierId, isManual: true }
            : { isManual: true }),
        },
        include: { courier: true },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ASSIGNMENT_UPDATE',
          entityType: 'CourierAssignment',
          entityId: id,
          oldValues: { courierId: assignment.courierId },
          newValues: {
            courierId: courierId ?? assignment.courierId,
            stopOrder,
          },
        },
      });

      return u;
    });

    return c.json(
      AssignmentPatchResponseSchema.parse({
        id: updated.id,
        courierId: updated.courierId,
        courierEmail: updated.courier.email ?? null,
        stopOrder: null,
        isManual: updated.isManual,
      }),
      200,
    );
  },
);

export default app;
export { app };