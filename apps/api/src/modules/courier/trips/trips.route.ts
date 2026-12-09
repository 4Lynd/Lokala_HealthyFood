// Trip kurir (P9 Tahap 2). Source of truth: docs/PRD.md K-01..K-05 dan bagian 8.
// - POST /courier/trips                 : Mulai Trip per (kurir, tanggal, sesi) di jendela antar sesi.
// - GET  /courier/trips/:id/routes      : opsi rute A-D yang tersimpan (tanpa memanggil provider lagi).
// - POST /courier/trips/:id/select-route: pilih satu opsi, trip IN_PROGRESS.
// - PATCH /courier/stops/:id            : DELIVERED (foto wajib) / FAILED (alasan wajib), multipart.
// - POST /courier/trips/:id/complete    : selesaikan trip (semua stop sudah final).
// - GET  /courier/stops/:id/proof       : foto bukti (hanya kurir pemilik trip).
// Kepemilikan selalu masuk `where` query (courierId = kurir login); milik kurir lain => 404.
// Perubahan status stop/trip/OrderDay + status log terjadi dalam satu transaksi.
import { Hono } from 'hono';
import { z } from 'zod';
import { Prisma } from '@lokala/db';
import {
  StopPatchFieldsSchema,
  TripCreateBodySchema,
  TripSelectRouteBodySchema,
  jakartaDateTimeToUtc,
  orderDayDateString,
} from '@lokala/shared';
import type { RoutingPoint } from '@lokala/routing';
import { requireAuth, requireRole, type AuthVariables } from '../../../middleware/auth';
import { db } from '../../../lib/db';
import { loadDeliveryConfig } from '../../../lib/delivery';
import { loadScheduleSettings } from '../../../lib/schedule-settings';
import { buildTripRouteOptions } from '../../../lib/routes';
import { getRoutesProvider } from './provider';
import { saveProofPhoto, readProofPhoto, validateProofFile, PROOF_DIR } from './proof-storage';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';

const app = new Hono<{ Variables: AuthVariables }>();

app.onError((_err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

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

async function parseJson(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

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

// ---- POST /courier/trips (Mulai Trip) ----
app.post('/courier/trips', requireAuth, requireRole('COURIER'), async (c) => {
  const validation = TripCreateBodySchema.safeParse(await parseJson(c));
  if (!validation.success) {
    return c.json(invalid(validation.error.issues[0]?.message ?? 'Input tidak valid'), 400);
  }
  const { date, slot } = validation.data;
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

// ---- GET /courier/trips/:id/routes ----
app.get('/courier/trips/:id/routes', requireAuth, requireRole('COURIER'), async (c) => {
  const { id: courierId } = c.get('user');
  const trip = await db.trip.findFirst({
    where: { id: c.req.param('id'), courierId },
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
app.post('/courier/trips/:id/select-route', requireAuth, requireRole('COURIER'), async (c) => {
  const validation = TripSelectRouteBodySchema.safeParse(await parseJson(c));
  if (!validation.success) {
    return c.json(invalid(validation.error.issues[0]?.message ?? 'Input tidak valid'), 400);
  }
  const { option } = validation.data;
  const { id: courierId } = c.get('user');
  const tripId = c.req.param('id');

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

  return c.json({ trip: { id: tripId, status: 'IN_PROGRESS', selectedRoute: option } }, 200);
});

// ---- PATCH /courier/stops/:id (multipart: status, reason?, photo?) ----
app.patch('/courier/stops/:id', requireAuth, requireRole('COURIER'), async (c) => {
  const { id: courierId } = c.get('user');
  const stopId = c.req.param('id');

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

  return c.json({ id: stopId, orderDayId: stop.orderDayId, status, deliveredAt }, 200);
});

// ---- POST /courier/trips/:id/complete ----
app.post('/courier/trips/:id/complete', requireAuth, requireRole('COURIER'), async (c) => {
  const { id: courierId } = c.get('user');
  const tripId = c.req.param('id');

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

  return c.json({ trip: { id: tripId, status: 'COMPLETED' } }, 200);
});

// ---- GET /courier/stops/:id/proof ----
app.get('/courier/stops/:id/proof', requireAuth, requireRole('COURIER'), async (c) => {
  const { id: courierId } = c.get('user');
  const stop = await db.tripStop.findFirst({
    where: { id: c.req.param('id'), trip: { courierId } },
    select: { proofPhotoPath: true },
  });
  if (!stop || !stop.proofPhotoPath) {
    return c.json(notFound('Foto bukti tidak ditemukan'), 404);
  }
  const file = await readProofPhoto(stop.proofPhotoPath);
  if (!file) {
    return c.json(notFound('Foto bukti tidak ditemukan'), 404);
  }
  return new Response(new Uint8Array(file.bytes), {
    status: 200,
    headers: { 'Content-Type': file.type, 'Cache-Control': 'private, no-store' },
  });
});

export default app;
export { app };
