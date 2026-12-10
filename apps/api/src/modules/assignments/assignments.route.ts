// Assignment endpoints (M8 + P10 Admin).
// Source of truth: docs/PRD.md §8 (zona + penugasan kurir), A-07.
// - GET /admin/assignments : daftar penugasan & sesi belum tertugas per tanggal/sesi.
// - POST /admin/assignments/generate : hasil pengelompokan otomatis per tanggal.
// - PATCH /admin/assignments/:id : edit manual penugasan.
import { createRoute, z } from '@hono/zod-openapi';
import { clusterByCapacity, haversineKm, type RoutingPoint } from '@lokala/routing';
import {
  AssignmentGenerateBodySchema,
  AssignmentGenerateResponseSchema,
  AssignmentListQuerySchema,
  AssignmentListResponseSchema,
  AssignmentPatchBodySchema,
  AssignmentPatchResponseSchema,
  orderDayDateString,
  type MealSlot,
} from '@lokala/shared';
import { db } from '../../lib/db';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const AssignmentIdParamSchema = z.object({
  id: z.string().min(1),
});

function readDepotCoordinates(value: unknown): { latitude: number; longitude: number } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const lat = 'latitude' in value ? value.latitude : undefined;
  const lng = 'longitude' in value ? value.longitude : undefined;
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return { latitude: lat, longitude: lng };
  }
  return null;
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

const listAssignmentsRoute = createRoute({
  method: 'get',
  path: '/admin/assignments',
  tags: ['Assignments'],
  summary: 'Daftar penugasan kurir dan sesi pesanan pada tanggal tertentu (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    query: AssignmentListQuerySchema,
  },
  responses: {
    200: {
      description: 'Daftar penugasan kurir per sesi pada tanggal terpilih',
      content: {
        'application/json': {
          schema: AssignmentListResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Parameter tanggal atau sesi tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /admin/assignments?date=YYYY-MM-DD&slot=LUNCH|DINNER ----
app.openapi(listAssignmentsRoute, async (c) => {
  const { date: queryDate, slot: querySlot } = c.req.valid('query');
  const sessionSlots: MealSlot[] = querySlot ? [querySlot] : ['LUNCH', 'DINNER'];

  const settings = await getSettingValues();
  const depotCoords = readDepotCoordinates(settings['depot']);

  const orderDays = await db.orderDay.findMany({
    where: {
      status: { notIn: ['CANCELLED', 'CANCEL_PENDING'] },
      mealSlot: { in: sessionSlots },
      order: { status: 'PAID' },
    },
    include: {
      courierAssignment: {
        include: {
          courier: { select: { id: true, email: true } },
        },
      },
      order: {
        include: {
          user: {
            select: {
              email: true,
              addresses: { where: { isDefault: true } },
            },
          },
        },
      },
    },
    orderBy: [{ mealSlot: 'asc' }, { updatedAt: 'asc' }],
  });

  let totalAssigned = 0;
  let totalUnassigned = 0;
  let totalUnassignable = 0;
  let totalBoxes = 0;

  const items: Array<z.infer<typeof AssignmentListResponseSchema>['assignments'][number]> = [];

  for (const od of orderDays) {
    const dayDate = orderDayDateString(od.order.weekStart, od.dayOfWeek);
    if (dayDate !== queryDate) continue;

    totalBoxes += od.quantity;
    const defaultAddress = od.order.user.addresses[0];
    const hasValidCoords =
      Boolean(defaultAddress) &&
      typeof defaultAddress?.latitude === 'number' &&
      Number.isFinite(defaultAddress.latitude) &&
      typeof defaultAddress?.longitude === 'number' &&
      Number.isFinite(defaultAddress.longitude);

    const distanceKm =
      depotCoords && defaultAddress && hasValidCoords
        ? Number(
            haversineKm(
              depotCoords.latitude,
              depotCoords.longitude,
              defaultAddress.latitude,
              defaultAddress.longitude,
            ).toFixed(2),
          )
        : null;

    if (od.courierAssignment) {
      totalAssigned += 1;
      items.push({
        id: od.courierAssignment.id,
        orderId: od.orderId,
        orderDayId: od.id,
        courierId: od.courierAssignment.courierId,
        courierEmail: od.courierAssignment.courier.email,
        dayOfWeek: od.dayOfWeek,
        mealSlot: od.mealSlot,
        quantity: od.quantity,
        status: od.status,
        isManual: od.courierAssignment.isManual,
        unassignable: false,
        reason: null,
        assigned: true,
        customerEmail: od.order.user.email,
        addressLabel: defaultAddress ? defaultAddress.label : null,
        city: defaultAddress ? defaultAddress.city : null,
        distanceKm,
      });
    } else if (!hasValidCoords) {
      totalUnassignable += 1;
      items.push({
        id: '',
        orderId: od.orderId,
        orderDayId: od.id,
        courierId: '',
        courierEmail: null,
        dayOfWeek: od.dayOfWeek,
        mealSlot: od.mealSlot,
        quantity: od.quantity,
        status: od.status,
        isManual: false,
        unassignable: true,
        reason: 'Alamat default atau koordinat belum tersedia',
        assigned: false,
        customerEmail: od.order.user.email,
        addressLabel: defaultAddress ? defaultAddress.label : null,
        city: defaultAddress ? defaultAddress.city : null,
        distanceKm: null,
      });
    } else {
      totalUnassigned += 1;
      items.push({
        id: '',
        orderId: od.orderId,
        orderDayId: od.id,
        courierId: '',
        courierEmail: null,
        dayOfWeek: od.dayOfWeek,
        mealSlot: od.mealSlot,
        quantity: od.quantity,
        status: od.status,
        isManual: false,
        unassignable: false,
        reason: null,
        assigned: false,
        customerEmail: od.order.user.email,
        addressLabel: defaultAddress ? defaultAddress.label : null,
        city: defaultAddress ? defaultAddress.city : null,
        distanceKm,
      });
    }
  }

  return c.json(
    AssignmentListResponseSchema.parse({
      date: queryDate,
      totalAssigned,
      totalUnassigned,
      totalUnassignable,
      totalBoxes,
      assignments: items,
    }),
    200,
  );
});

const generateAssignmentsRoute = createRoute({
  method: 'post',
  path: '/admin/assignments/generate',
  tags: ['Assignments'],
  summary: 'Kelompokkan dan tugaskan kurir otomatis per tanggal/sesi (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AssignmentGenerateBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Hasil penugasan kurir otomatis',
      content: {
        'application/json': {
          schema: AssignmentGenerateResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid, depot belum diatur, atau belum ada kurir aktif'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- POST /admin/assignments/generate ----
app.openapi(generateAssignmentsRoute, async (c) => {
  const { date: queryDate, slot: querySlot } = c.req.valid('json');
  const { id: adminId } = c.get('user');

  const settings = await getSettingValues();
  const depotValue = settings['depot'];
  const capacityValue = settings['default_courier_capacity'];

  if (!depotValue || typeof depotValue !== 'object' || Array.isArray(depotValue)) {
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
  const depotCoords = readDepotCoordinates(depotValue);
  if (!depotCoords) {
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
  const depotLat = depotCoords.latitude;
  const depotLng = depotCoords.longitude;

  const capacity =
    typeof capacityValue === 'number' && capacityValue >= 1 ? capacityValue : 20;

  // Sesi yang diproses: satu sesi bila `slot` diisi, atau kedua sesi sekaligus.
  const sessionSlots: MealSlot[] = querySlot ? [querySlot] : ['LUNCH', 'DINNER'];

  const orderDays = await db.orderDay.findMany({
    where: {
      status: { in: ['SCHEDULED', 'IN_PRODUCTION', 'READY'] },
      mealSlot: { in: sessionSlots },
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
    mealSlot: MealSlot;
    quantity: number;
    lat: number;
    lng: number;
  };
  type UnassignableItem = {
    orderDayId: string;
    orderId: string;
    dayOfWeek: number;
    mealSlot: MealSlot;
    quantity: number;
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
        mealSlot: od.mealSlot,
        quantity: od.quantity,
        reason: 'Alamat default atau koordinat belum tersedia',
      });
      continue;
    }

    eligible.push({
      orderDayId: od.id,
      orderId: od.orderId,
      dayOfWeek: od.dayOfWeek,
      mealSlot: od.mealSlot,
      quantity: od.quantity,
      lat: defaultAddress.latitude,
      lng: defaultAddress.longitude,
    });
  }

  const couriers = await db.user.findMany({
    where: { role: 'COURIER', isActive: true },
    orderBy: { createdAt: 'asc' },
  });

  if (eligible.length > 0 && couriers.length === 0) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Belum ada kurir aktif untuk menerima penugasan',
        },
      },
      400,
    );
  }

  const eligibleById = new Map<string, EligiblePoint>();
  for (const e of eligible) {
    eligibleById.set(e.orderDayId, e);
  }
  const eligibleIds = new Set(eligible.map((e) => e.orderDayId));

  // Beban penugasan yang sudah ada per (kurir, sesi) pada tanggal ini.
  // OrderDay yang sedang diregenerasi tidak dihitung (akan diganti/dipertahankan).
  const existingAssignments = await db.courierAssignment.findMany({
    include: {
      orderDay: { select: { dayOfWeek: true, mealSlot: true } },
      order: { select: { weekStart: true } },
    },
  });

  const existingByOrderDayId = new Map<
    string,
    { id: string; courierId: string; isManual: boolean }
  >();
  const loadByCourierSlot = new Map<string, number>();

  for (const assignment of existingAssignments) {
    const assignmentDate = orderDayDateString(
      assignment.order.weekStart,
      assignment.orderDay.dayOfWeek,
    );
    if (assignmentDate !== queryDate) continue;
    if (!sessionSlots.includes(assignment.orderDay.mealSlot)) continue;

    if (eligibleIds.has(assignment.orderDayId)) {
      existingByOrderDayId.set(assignment.orderDayId, {
        id: assignment.id,
        courierId: assignment.courierId,
        isManual: assignment.isManual,
      });
      continue;
    }

    // Penugasan lain (mis. hasil edit manual) mengisi kapasitas jadwal ini.
    const loadKey = `${assignment.courierId}|${assignment.orderDay.mealSlot}`;
    loadByCourierSlot.set(loadKey, (loadByCourierSlot.get(loadKey) ?? 0) + 1);
  }

  const createdAssignments: Array<{
    id: string;
    orderDayId: string;
    courierId: string;
  }> = [];

  let courierCursor = 0;

  await db.$transaction(async (tx) => {
    for (const slot of sessionSlots) {
      const sessionPoints = eligible.filter((e) => e.mealSlot === slot);
      if (sessionPoints.length === 0) continue;

      const sessionById = new Map<string, EligiblePoint>();
      for (const sessionPoint of sessionPoints) {
        sessionById.set(sessionPoint.orderDayId, sessionPoint);
      }

      const points: RoutingPoint[] = sessionPoints.map((e) => ({
        id: e.orderDayId,
        lat: e.lat,
        lng: e.lng,
      }));
      const depot: RoutingPoint = { id: 'depot', lat: depotLat, lng: depotLng };
      const clusters = clusterByCapacity({ depot, points, capacity });

      for (const cluster of clusters) {
        if (cluster.points.length === 0) continue;

        // Kurir pertama (rotasi) yang masih punya ruang pada jadwal sesi ini.
        let chosen: { id: string } | null = null;
        for (let i = 0; i < couriers.length; i += 1) {
          const candidate = couriers[(courierCursor + i) % couriers.length];
          if (!candidate) continue;
          const candidateLoad = loadByCourierSlot.get(`${candidate.id}|${slot}`) ?? 0;
          if (candidateLoad + cluster.points.length <= capacity) {
            chosen = candidate;
            break;
          }
        }

        if (!chosen) {
          // Semua kurir penuh pada jadwal ini: laporkan, jangan buat penugasan.
          for (const point of cluster.points) {
            const data = sessionById.get(point.id);
            if (!data) continue;
            unassignable.push({
              orderDayId: data.orderDayId,
              orderId: data.orderId,
              dayOfWeek: data.dayOfWeek,
              mealSlot: data.mealSlot,
              quantity: data.quantity,
              reason: `Kapasitas kurir penuh pada jadwal ${slot} (maksimal ${capacity} paket per jadwal)`,
            });
          }
          continue;
        }

        const chosenLoadKey = `${chosen.id}|${slot}`;
        loadByCourierSlot.set(
          chosenLoadKey,
          (loadByCourierSlot.get(chosenLoadKey) ?? 0) + cluster.points.length,
        );
        courierCursor += 1;

        for (const point of cluster.points) {
          const data = sessionById.get(point.id);
          if (!data) continue;

          // Idempotensi per sesi: penugasan hasil edit manual tidak ditimpa.
          const existing = existingByOrderDayId.get(data.orderDayId);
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
              orderDayId: data.orderDayId,
              courierId: chosen.id,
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
                courierId: chosen.id,
                orderDayId: data.orderDayId,
                mealSlot: data.mealSlot,
                quantity: data.quantity,
              },
            },
          });

          createdAssignments.push({
            id: created.id,
            orderDayId: data.orderDayId,
            courierId: chosen.id,
          });
        }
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
      mealSlot: eligibleData ? eligibleData.mealSlot : ('LUNCH' as const),
      quantity: eligibleData ? eligibleData.quantity : 1,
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

  const totalBoxes = eligible.reduce((sum, e) => sum + e.quantity, 0);

  const response = {
    date: queryDate,
    totalAssignable: eligible.length,
    totalUnassignable: unassignable.length,
    totalBoxes,
    assignments: [
      ...assignments,
      ...unassignable.map((u) => ({
        id: '',
        orderId: u.orderId,
        orderDayId: u.orderDayId,
        courierId: '',
        courierEmail: null,
        dayOfWeek: u.dayOfWeek,
        mealSlot: u.mealSlot,
        quantity: u.quantity,
        status: '',
        isManual: false,
        unassignable: true,
        reason: u.reason,
      })),
    ],
  };

  return c.json(AssignmentGenerateResponseSchema.parse(response), 200);
});

const patchAssignmentRoute = createRoute({
  method: 'patch',
  path: '/admin/assignments/{id}',
  tags: ['Assignments'],
  summary: 'Pindahkan kurir penugasan secara manual (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: AssignmentIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AssignmentPatchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Penugasan berhasil diperbarui secara manual',
      content: {
        'application/json': {
          schema: AssignmentPatchResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Kurir tidak aktif/bukan COURIER atau kapasitas kurir terlampaui'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Penugasan tidak ditemukan'),
  },
});

// ---- PATCH /admin/assignments/:id ----
app.openapi(patchAssignmentRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { courierId, stopOrder } = c.req.valid('json');
  const { id: adminId } = c.get('user');

  const assignment = await db.courierAssignment.findUnique({
    where: { id },
    include: {
      orderDay: { select: { dayOfWeek: true, mealSlot: true } },
      order: { select: { weekStart: true } },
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

    // Kapasitas dihitung per jadwal = (tanggal, sesi). Satu sesi = satu stop,
    // berapa pun jumlah box-nya.
    const targetDate = orderDayDateString(
      assignment.order.weekStart,
      assignment.orderDay.dayOfWeek,
    );
    const targetSlot = assignment.orderDay.mealSlot;

    const targetAssignments = await db.courierAssignment.findMany({
      where: { courierId },
      include: {
        orderDay: { select: { dayOfWeek: true, mealSlot: true } },
        order: { select: { weekStart: true } },
      },
    });

    let sameScheduleAssignments = 0;
    for (const ta of targetAssignments) {
      if (ta.id === assignment.id) continue;
      if (ta.orderDay.mealSlot !== targetSlot) continue;
      const taDate = orderDayDateString(ta.order.weekStart, ta.orderDay.dayOfWeek);
      if (taDate === targetDate) {
        sameScheduleAssignments += 1;
      }
    }

    const settings = await getSettingValues();
    const capacityValue = settings['default_courier_capacity'];
    const capacity =
      typeof capacityValue === 'number' && capacityValue >= 1 ? capacityValue : 20;

    if (sameScheduleAssignments + 1 > capacity) {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: `Kapasitas kurir terlampaui pada jadwal ${targetSlot} (maksimal ${capacity} paket per jadwal)`,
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
});

export default app;
export { app };
