// Trip kurir (P9 Tahap 2 + K0 OpenAPI). Source of truth: docs/PRD.md K-01..K-05 dan bagian 8.
// - GET  /courier/deliveries            : daftar pengantaran hari ini dikelompokkan per sesi (milik kurir).
// - POST /courier/trips                 : Mulai Trip per (kurir, tanggal, sesi) di jendela antar sesi.
// - GET  /courier/trips/:id/routes      : opsi rute A-D yang tersimpan (tanpa memanggil provider lagi).
// - POST /courier/trips/:id/select-route: pilih satu opsi, trip IN_PROGRESS.
// - PATCH /courier/stops/:id            : DELIVERED (foto wajib) / FAILED (alasan wajib), multipart.
// - POST /courier/trips/:id/complete    : selesaikan trip (semua stop sudah final).
// - GET  /courier/stops/:id/proof       : foto bukti (hanya kurir pemilik trip).
// Kepemilikan selalu masuk `where` query (courierId = kurir login); milik kurir lain => 404.
// Perubahan status stop/trip/OrderDay + status log terjadi dalam satu transaksi.
import { createRoute } from '@hono/zod-openapi';
import { Prisma } from '@lokala/db';
import {
  CourierDeliveriesQuerySchema,
  CourierDeliveriesResponseSchema,
  StopIdParamSchema,
  StopPatchFieldsSchema,
  StopPatchResponseSchema,
  TripCompleteResponseSchema,
  TripCreateBodySchema,
  TripCreateResponseSchema,
  TripIdParamSchema,
  TripRoutesResponseSchema,
  TripSelectRouteBodySchema,
  TripSelectRouteResponseSchema,
  jakartaDateTimeToUtc,
  jakartaTodayDateString,
  orderDayDateString,
  type CourierDeliveryItem,
  type CourierDeliverySession,
  type MealSlot,
} from '@lokala/shared';
import type { RoutingPoint } from '@lokala/routing';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../../lib/openapi';
import { requireAuth, requireRole, type AuthVariables } from '../../../middleware/auth';
import { db } from '../../../lib/db';
import { loadDeliveryConfig } from '../../../lib/delivery';
import { loadScheduleSettings } from '../../../lib/schedule-settings';
import { buildTripRouteOptions } from '../../../lib/routes';
import { getRoutesProvider } from './provider';
import { saveProofPhoto, readProofPhoto, validateProofFile, PROOF_DIR } from './proof-storage';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

class ConflictError extends Error {}

function conflict(message: string) {
  return { error: { code: 'CONFLICT', message } };
}

function notFound(message: string) {
  return { error: { code: 'NOT_FOUND', message } };
}

function invalid(message: string) {
  return { error: { code: 'VALIDATION_ERROR', message } };
}

// RouteOption.stopOrder (Json) = { stopIds: TripStop.id[], estimated }. `estimated` true bila
// opsi dihitung dengan fallback haversine (provider gagal); tidak ada kolom khusus.
const RouteStopOrderSchema = z.object({
  stopIds: z.array(z.string()),
  estimated: z.boolean(),
});

async function removeProofFile(name: string | null): Promise<void> {
  if (!name) return;
  try {
    await unlink(join(PROOF_DIR, name));
  } catch {
    // File sudah tidak ada: tidak masalah.
  }
}

async function loadSectorCount(): Promise<4 | 8> {
  const setting = await db.setting.findUnique({ where: { key: 'zone_sector_count' } });
  return setting?.value === 4 ? 4 : 8;
}

function presentRoute(r: {
  optionName: string;
  totalDistance: number;
  totalDuration: number;
  stopOrder: Prisma.JsonValue;
  polyline: string | null;
}) {
  const parsed = RouteStopOrderSchema.safeParse(r.stopOrder);
  return {
    option: r.optionName,
    totalDistanceMeters: r.totalDistance,
    totalDurationSeconds: r.totalDuration,
    stopIds: parsed.success ? parsed.data.stopIds : [],
    estimated: parsed.success ? parsed.data.estimated : false,
    polyline: r.polyline,
  };
}

// ---- GET /courier/deliveries ----
const getCourierDeliveriesRoute = createRoute({
  method: 'get',
  path: '/courier/deliveries',
  tags: ['Courier Trips'],
  summary: 'Daftar pengantaran hari ini milik kurir, dikelompokkan per sesi',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    query: CourierDeliveriesQuerySchema,
  },
  responses: {
    200: {
      description: 'Daftar pengantaran kurir per sesi (LUNCH dan DINNER)',
      content: { 'application/json': { schema: CourierDeliveriesResponseSchema } },
    },
    400: jsonErrorResponse('Parameter tanggal tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(getCourierDeliveriesRoute, async (c) => {
  const { date: queryDate } = c.req.valid('query');
  const date = queryDate ?? jakartaTodayDateString();
  const { id: courierId } = c.get('user');

  const { windows } = await loadScheduleSettings();
  const tripDate = new Date(`${date}T00:00:00Z`);
  const trips = await db.trip.findMany({
    where: { courierId, date: tripDate },
    select: { id: true, mealSlot: true, status: true, selectedRoute: true },
  });
  const tripBySlot = new Map(trips.map((t) => [t.mealSlot, t]));

  const assignments = await db.courierAssignment.findMany({
    where: {
      courierId,
      order: { status: 'PAID' },
      orderDay: { status: { notIn: ['CANCELLED', 'CANCEL_PENDING'] } },
    },
    include: {
      orderDay: {
        include: {
          tripStop: true,
          order: {
            include: {
              user: {
                select: {
                  name: true,
                  phone: true,
                  addresses: { where: { isDefault: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { assignedAt: 'asc' },
  });

  const now = new Date();
  const slots: MealSlot[] = ['LUNCH', 'DINNER'];
  const sessions: CourierDeliverySession[] = slots.map((slot) => {
    const window = windows[slot];
    const windowStart = jakartaDateTimeToUtc(date, window.courierStart);
    const windowEnd = jakartaDateTimeToUtc(date, window.courierEnd);
    const inWindow = now.getTime() >= windowStart.getTime() && now.getTime() < windowEnd.getTime();
    const trip = tripBySlot.get(slot) ?? null;
    const isActiveTrip =
      trip !== null && (trip.status === 'SCHEDULED' || trip.status === 'IN_PROGRESS');

    const items: CourierDeliveryItem[] = [];
    for (const a of assignments) {
      const od = a.orderDay;
      if (od.mealSlot !== slot) continue;
      if (orderDayDateString(od.order.weekStart, od.dayOfWeek) !== date) continue;

      const address = od.order.user.addresses[0] ?? null;
      const stop = od.tripStop;
      items.push({
        orderDayId: od.id,
        orderId: od.orderId,
        status: od.status,
        quantity: od.quantity,
        customerName: od.order.user.name ?? null,
        customerPhone: isActiveTrip ? (od.order.user.phone ?? null) : null,
        address: address
          ? {
              label: address.label,
              street: address.street,
              city: address.city,
              postalCode: address.postalCode,
              note: address.note ?? null,
              latitude: address.latitude,
              longitude: address.longitude,
            }
          : null,
        orderNote: od.note ?? null,
        stopId: stop ? stop.id : null,
        stopStatus: stop ? stop.status : null,
        stopOrder: stop ? stop.stopOrder : null,
        failedReason: stop?.failedReason ?? null,
        hasProofPhoto: Boolean(stop?.proofPhotoPath),
      });
    }

    items.sort((a, b) => {
      if (a.stopOrder !== null && b.stopOrder !== null) {
        return a.stopOrder - b.stopOrder;
      }
      if (a.stopOrder !== null) return -1;
      if (b.stopOrder !== null) return 1;
      return 0;
    });

    const readyCount = items.filter((item) => item.status === 'READY').length;
    const totalBoxes = items.reduce((sum, item) => sum + item.quantity, 0);

    return {
      slot,
      window: {
        courierStart: window.courierStart,
        courierEnd: window.courierEnd,
      },
      canStartTrip: trip === null && inWindow && readyCount > 0,
      trip: trip
        ? {
            id: trip.id,
            status: trip.status,
            selectedRoute: trip.selectedRoute,
          }
        : null,
      totalStops: items.length,
      totalBoxes,
      readyCount,
      items,
    };
  });

  return c.json({ date, sessions }, 200);
});

// ---- POST /courier/trips (Mulai Trip) ----
const createTripRoute = createRoute({
  method: 'post',
  path: '/courier/trips',
  tags: ['Courier Trips'],
  summary: 'Mulai Trip per (kurir, tanggal, sesi) di jendela antar sesi',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: TripCreateBodySchema } },
    },
  },
  responses: {
    201: {
      description: 'Trip berhasil dibuat beserta 4 opsi rute A-D',
      content: { 'application/json': { schema: TripCreateResponseSchema } },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    409: jsonErrorResponse('Di luar jendela sesi, trip sudah ada, atau tidak ada pesanan READY'),
    500: jsonErrorResponse('Konfigurasi depot belum diatur'),
  },
});

app.openapi(createTripRoute, async (c) => {
  const { date, slot } = c.req.valid('json');
  const { id: courierId } = c.get('user');

  // Jendela antar sesi [courierStart, courierEnd) WIB dari setting meal_slot_windows.
  const { windows } = await loadScheduleSettings();
  const window = windows[slot];
  const windowStart = jakartaDateTimeToUtc(date, window.courierStart);
  const windowEnd = jakartaDateTimeToUtc(date, window.courierEnd);
  const now = new Date();
  if (now.getTime() < windowStart.getTime() || now.getTime() >= windowEnd.getTime()) {
    return c.json(
      conflict(`Mulai Trip hanya bisa pada jendela antar sesi ${slot} (${window.courierStart}-${window.courierEnd} WIB)`),
      409,
    );
  }

  const tripDate = new Date(`${date}T00:00:00Z`);
  const existing = await db.trip.findUnique({
    where: { courierId_date_mealSlot: { courierId, date: tripDate, mealSlot: slot } },
    select: { id: true },
  });
  if (existing) {
    return c.json(conflict('Trip untuk tanggal dan sesi ini sudah dibuat'), 409);
  }

  const delivery = await loadDeliveryConfig();
  if (!delivery) {
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }

  // Penugasan milik kurir ini (kepemilikan di where), sesi ini, order PAID.
  const assignments = await db.courierAssignment.findMany({
    where: { courierId, orderDay: { mealSlot: slot }, order: { status: 'PAID' } },
    include: {
      orderDay: {
        include: { order: { include: { user: { include: { addresses: true } } } } },
      },
    },
    orderBy: { assignedAt: 'asc' },
  });

  const skipped: Array<{ orderDayId: string; reason: string }> = [];
  const eligible: Array<{ orderDayId: string; quantity: number; lat: number; lng: number }> = [];
  for (const a of assignments) {
    const od = a.orderDay;
    if (orderDayDateString(od.order.weekStart, od.dayOfWeek) !== date) continue;
    if (od.status !== 'READY') {
      skipped.push({ orderDayId: od.id, reason: `Status ${od.status}, belum READY` });
      continue;
    }
    const address = od.order.user.addresses.find((x) => x.isDefault);
    if (!address) {
      skipped.push({ orderDayId: od.id, reason: 'Alamat default belum tersedia' });
      continue;
    }
    eligible.push({ orderDayId: od.id, quantity: od.quantity, lat: address.latitude, lng: address.longitude });
  }

  if (eligible.length === 0) {
    return c.json(conflict('Tidak ada pengantaran berstatus READY untuk trip ini'), 409);
  }

  // Empat opsi rute (provider mock/Google; fallback haversine bila provider gagal).
  const points: RoutingPoint[] = eligible.map((e) => ({ id: e.orderDayId, lat: e.lat, lng: e.lng }));
  const routeResults = await buildTripRouteOptions(getRoutesProvider(), {
    origin: { id: 'depot', lat: delivery.depotLat, lng: delivery.depotLng },
    stops: points,
    sectorCount: await loadSectorCount(),
  });
  const optionA = routeResults.find((r) => r.option === 'A');
  const initialOrder = new Map<string, number>();
  (optionA?.orderedStopIds ?? points.map((p) => p.id)).forEach((id, i) => initialOrder.set(id, i + 1));

  try {
    const created = await db.$transaction(async (tx) => {
      const trip = await tx.trip.create({
        data: {
          courierId,
          date: tripDate,
          mealSlot: slot,
          status: 'SCHEDULED',
          tripStops: {
            create: eligible.map((e) => ({
              orderDayId: e.orderDayId,
              stopOrder: initialOrder.get(e.orderDayId) ?? 0,
              quantity: e.quantity,
              latitude: e.lat,
              longitude: e.lng,
            })),
          },
        },
        include: { tripStops: true },
      });
      const stopIdByOrderDay = new Map<string, string>(trip.tripStops.map((s) => [s.orderDayId, s.id]));

      await tx.routeOption.createMany({
        data: routeResults.map((r) => ({
          tripId: trip.id,
          optionName: r.option,
          totalDistance: r.distanceMeters,
          totalDuration: r.durationSeconds,
          stopOrder: {
            stopIds: r.orderedStopIds.map((id) => stopIdByOrderDay.get(id) ?? id),
            estimated: r.estimated,
          },
          polyline: r.polyline,
        })),
      });
      await tx.statusLog.create({
        data: { userId: courierId, entityType: 'Trip', entityId: trip.id, oldStatus: null, newStatus: 'SCHEDULED' },
      });
      return trip;
    });

    const routes = await db.routeOption.findMany({ where: { tripId: created.id }, orderBy: { optionName: 'asc' } });
    return c.json(
      {
        trip: { id: created.id, status: created.status, date, mealSlot: slot },
        stops: created.tripStops
          .sort((a, b) => a.stopOrder - b.stopOrder)
          .map((s) => ({
            id: s.id,
            orderDayId: s.orderDayId,
            stopOrder: s.stopOrder,
            mealSlot: slot,
            quantity: s.quantity,
            status: s.status,
            latitude: s.latitude,
            longitude: s.longitude,
          })),
        routes: routes.map(presentRoute),
        skipped,
      },
      201,
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return c.json(conflict('Trip untuk tanggal dan sesi ini sudah dibuat'), 409);
    }
    throw err;
  }
});

// ---- GET /courier/trips/:id/routes ----
const getTripRoutesRoute = createRoute({
  method: 'get',
  path: '/courier/trips/{id}/routes',
  tags: ['Courier Trips'],
  summary: 'Ambil opsi rute A-D yang tersimpan untuk trip kurir',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    params: TripIdParamSchema,
  },
  responses: {
    200: {
      description: 'Daftar opsi rute A-D milik trip',
      content: { 'application/json': { schema: TripRoutesResponseSchema } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Trip tidak ditemukan'),
  },
});

app.openapi(getTripRoutesRoute, async (c) => {
  const { id: courierId } = c.get('user');
  const { id: tripId } = c.req.valid('param');
  const trip = await db.trip.findFirst({
    where: { id: tripId, courierId },
    include: { routeOptions: { orderBy: { optionName: 'asc' } } },
  });
  if (!trip) {
    return c.json(notFound('Trip tidak ditemukan'), 404);
  }
  return c.json(
    {
      trip: { id: trip.id, status: trip.status, selectedRoute: trip.selectedRoute },
      routes: trip.routeOptions.map(presentRoute),
    },
    200,
  );
});

// ---- POST /courier/trips/:id/select-route ----
const selectTripRouteRoute = createRoute({
  method: 'post',
  path: '/courier/trips/{id}/select-route',
  tags: ['Courier Trips'],
  summary: 'Pilih opsi rute A-D dan mulai perjalanan (IN_PROGRESS)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    params: TripIdParamSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: TripSelectRouteBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Rute terpilih, trip dimulai',
      content: { 'application/json': { schema: TripSelectRouteResponseSchema } },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Trip atau opsi rute tidak ditemukan'),
    409: jsonErrorResponse('Trip sudah dimulai atau status pengantaran berubah'),
    500: jsonErrorResponse('Data urutan rute tidak valid'),
  },
});

app.openapi(selectTripRouteRoute, async (c) => {
  const { option } = c.req.valid('json');
  const { id: courierId } = c.get('user');
  const { id: tripId } = c.req.valid('param');

  const trip = await db.trip.findFirst({
    where: { id: tripId, courierId },
    include: { routeOptions: true, tripStops: true },
  });
  if (!trip) {
    return c.json(notFound('Trip tidak ditemukan'), 404);
  }
  const chosen = trip.routeOptions.find((r) => r.optionName === option);
  if (!chosen) {
    return c.json(notFound('Opsi rute tidak ditemukan'), 404);
  }
  const parsedOrder = RouteStopOrderSchema.safeParse(chosen.stopOrder);
  if (!parsedOrder.success) {
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }

  try {
    await db.$transaction(async (tx) => {
      // Conditional update: dua pilihan bersamaan, hanya satu yang lolos.
      const started = await tx.trip.updateMany({
        where: { id: tripId, courierId, status: 'SCHEDULED' },
        data: {
          status: 'IN_PROGRESS',
          startedAt: new Date(),
          selectedRoute: option,
          totalDistance: chosen.totalDistance,
          totalDuration: chosen.totalDuration,
        },
      });
      if (started.count !== 1) {
        throw new ConflictError('Trip sudah dimulai atau tidak dalam status SCHEDULED');
      }

      for (const [index, stopId] of parsedOrder.data.stopIds.entries()) {
        await tx.tripStop.updateMany({ where: { id: stopId, tripId }, data: { stopOrder: index + 1 } });
      }

      const orderDayIds = trip.tripStops.map((s) => s.orderDayId);
      const moved = await tx.orderDay.updateMany({
        where: { id: { in: orderDayIds }, status: 'READY' },
        data: { status: 'OUT_FOR_DELIVERY' },
      });
      if (moved.count !== orderDayIds.length) {
        throw new ConflictError('Ada pengantaran yang statusnya sudah berubah dari READY');
      }

      await tx.statusLog.create({
        data: { userId: courierId, entityType: 'Trip', entityId: tripId, oldStatus: 'SCHEDULED', newStatus: 'IN_PROGRESS' },
      });
      for (const orderDayId of orderDayIds) {
        await tx.statusLog.create({
          data: {
            userId: courierId,
            entityType: 'OrderDay',
            entityId: orderDayId,
            oldStatus: 'READY',
            newStatus: 'OUT_FOR_DELIVERY',
          },
        });
      }
    });
  } catch (err) {
    if (err instanceof ConflictError) {
      return c.json(conflict(err.message), 409);
    }
    throw err;
  }

  return c.json({ trip: { id: tripId, status: 'IN_PROGRESS' as const, selectedRoute: option } }, 200);
});

// ---- PATCH /courier/stops/:id (multipart: status, reason?, photo?) ----
const patchStopRoute = createRoute({
  method: 'patch',
  path: '/courier/stops/{id}',
  tags: ['Courier Trips'],
  summary: 'Ubah status stop menjadi DELIVERED (wajib foto) atau FAILED (wajib alasan)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    params: StopIdParamSchema,
  },
  responses: {
    200: {
      description: 'Status stop berhasil diperbarui',
      content: { 'application/json': { schema: StopPatchResponseSchema } },
    },
    400: jsonErrorResponse('Input atau file foto bukti tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Stop tidak ditemukan'),
    409: jsonErrorResponse('Trip tidak berjalan atau stop sudah final'),
  },
});

app.openapi(patchStopRoute, async (c) => {
  const { id: courierId } = c.get('user');
  const { id: stopId } = c.req.valid('param');

  // Kepemilikan di dalam query: stop dari trip kurir lain => 404.
  const stop = await db.tripStop.findFirst({
    where: { id: stopId, trip: { courierId } },
    include: { trip: { select: { id: true, status: true } } },
  });
  if (!stop) {
    return c.json(notFound('Stop tidak ditemukan'), 404);
  }

  let form: Record<string, string | File> = {};
  try {
    form = await c.req.parseBody();
  } catch {
    return c.json(invalid('Body harus multipart/form-data'), 400);
  }
  const rawReason = form['reason'];
  const fields = StopPatchFieldsSchema.safeParse({
    status: form['status'],
    reason: typeof rawReason === 'string' ? rawReason : undefined,
  });
  if (!fields.success) {
    return c.json(invalid(fields.error.issues[0]?.message ?? 'Input tidak valid'), 400);
  }
  const { status } = fields.data;
  const reason = fields.data.reason && fields.data.reason !== '' ? fields.data.reason : null;

  if (status === 'FAILED' && !reason) {
    return c.json(invalid('Alasan wajib diisi untuk status FAILED'), 400);
  }

  const photo = form['photo'];
  let photoData: { type: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array } | null = null;
  if (photo instanceof File) {
    const checked = await validateProofFile(photo);
    if (!checked.ok) {
      return c.json(invalid(checked.message), 400);
    }
    photoData = { type: checked.type, bytes: checked.bytes };
  }
  if (status === 'DELIVERED' && !photoData) {
    return c.json(invalid('Foto bukti wajib diunggah untuk status DELIVERED'), 400);
  }

  // Status stop tidak bisa diubah setelah trip selesai, dan stop final tidak bisa kembali.
  if (stop.trip.status !== 'IN_PROGRESS') {
    return c.json(conflict('Status stop hanya bisa diubah saat trip sedang berjalan'), 409);
  }
  if (stop.status !== 'PENDING') {
    return c.json(conflict('Stop sudah final dan tidak bisa diubah lagi'), 409);
  }

  const savedPhoto = photoData ? await saveProofPhoto(photoData.type, photoData.bytes) : null;
  const deliveredAt = status === 'DELIVERED' ? new Date() : null;

  try {
    await db.$transaction(async (tx) => {
      // Conditional update: dua permintaan bersamaan, hanya satu yang mengubah baris.
      const updated = await tx.tripStop.updateMany({
        where: { id: stopId, status: 'PENDING', trip: { courierId, status: 'IN_PROGRESS' } },
        data: { status, failedReason: status === 'FAILED' ? reason : null, proofPhotoPath: savedPhoto, deliveredAt },
      });
      if (updated.count !== 1) {
        throw new ConflictError('Stop sudah final atau trip tidak sedang berjalan');
      }
      const orderDay = await tx.orderDay.updateMany({
        where: { id: stop.orderDayId, status: 'OUT_FOR_DELIVERY' },
        data: { status },
      });
      if (orderDay.count !== 1) {
        throw new ConflictError('Status pengantaran sudah berubah');
      }
      await tx.statusLog.create({
        data: { userId: courierId, entityType: 'TripStop', entityId: stopId, oldStatus: 'PENDING', newStatus: status },
      });
      await tx.statusLog.create({
        data: {
          userId: courierId,
          entityType: 'OrderDay',
          entityId: stop.orderDayId,
          oldStatus: 'OUT_FOR_DELIVERY',
          newStatus: status,
        },
      });
    });
  } catch (err) {
    await removeProofFile(savedPhoto);
    if (err instanceof ConflictError) {
      return c.json(conflict(err.message), 409);
    }
    throw err;
  }

  return c.json(
    {
      id: stopId,
      orderDayId: stop.orderDayId,
      status,
      deliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
    },
    200,
  );
});

// ---- POST /courier/trips/:id/complete ----
const completeTripRoute = createRoute({
  method: 'post',
  path: '/courier/trips/{id}/complete',
  tags: ['Courier Trips'],
  summary: 'Selesaikan trip setelah seluruh stop berstatus final',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    params: TripIdParamSchema,
  },
  responses: {
    200: {
      description: 'Trip selesai',
      content: { 'application/json': { schema: TripCompleteResponseSchema } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Trip tidak ditemukan'),
    409: jsonErrorResponse('Masih ada stop PENDING atau trip tidak sedang berjalan'),
  },
});

app.openapi(completeTripRoute, async (c) => {
  const { id: courierId } = c.get('user');
  const { id: tripId } = c.req.valid('param');

  const trip = await db.trip.findFirst({ where: { id: tripId, courierId }, select: { id: true } });
  if (!trip) {
    return c.json(notFound('Trip tidak ditemukan'), 404);
  }

  try {
    await db.$transaction(async (tx) => {
      const pending = await tx.tripStop.count({ where: { tripId, status: 'PENDING' } });
      if (pending > 0) {
        throw new ConflictError(`Masih ada ${pending} stop yang belum DELIVERED atau FAILED`);
      }
      const done = await tx.trip.updateMany({
        where: { id: tripId, courierId, status: 'IN_PROGRESS' },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      if (done.count !== 1) {
        throw new ConflictError('Trip tidak sedang berjalan');
      }
      await tx.statusLog.create({
        data: { userId: courierId, entityType: 'Trip', entityId: tripId, oldStatus: 'IN_PROGRESS', newStatus: 'COMPLETED' },
      });
    });
  } catch (err) {
    if (err instanceof ConflictError) {
      return c.json(conflict(err.message), 409);
    }
    throw err;
  }

  return c.json({ trip: { id: tripId, status: 'COMPLETED' as const } }, 200);
});

// ---- GET /courier/stops/:id/proof ----
const getStopProofRoute = createRoute({
  method: 'get',
  path: '/courier/stops/{id}/proof',
  tags: ['Courier Trips'],
  summary: 'Unduh foto bukti pengantaran stop (hanya kurir pemilik trip)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('COURIER')] as const,
  request: {
    params: StopIdParamSchema,
  },
  responses: {
    200: {
      description: 'File gambar bukti pengantaran',
      content: {
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Foto bukti tidak ditemukan'),
  },
});

app.openapi(getStopProofRoute, async (c) => {
  const { id: courierId } = c.get('user');
  const { id: stopId } = c.req.valid('param');
  const stop = await db.tripStop.findFirst({
    where: { id: stopId, trip: { courierId } },
    select: { proofPhotoPath: true },
  });
  if (!stop || !stop.proofPhotoPath) {
    return c.json(notFound('Foto bukti tidak ditemukan'), 404);
  }
  const file = await readProofPhoto(stop.proofPhotoPath);
  if (!file) {
    return c.json(notFound('Foto bukti tidak ditemukan'), 404);
  }
  return c.body(new Uint8Array(file.bytes), 200, {
    'Content-Type': file.type,
    'Cache-Control': 'private, no-store',
  });
});

export default app;
export { app };
