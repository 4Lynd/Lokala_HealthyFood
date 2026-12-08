import { Hono } from 'hono';
import { z } from 'zod';
import {
  OrderCreateSchema,
  OrderResponseSchema,
  OrderNoteSchema,
  type MealSlot,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { loadDeliveryConfig, quoteDelivery } from '../../lib/delivery';

const app = new Hono<{ Variables: AuthVariables }>();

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

app.onError((err, c) => {
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
});

// Sanitasi catatan: hapus blok script/style (termasuk isinya), hapus tag HTML,
// trim, batasi 200 karakter.
function sanitizeNote(note: string | null | undefined): string | null {
  if (note === null || note === undefined) return null;
  let cleaned = note
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  return cleaned.slice(0, 200) || null;
}

// Baca setting cut-off time (JSON { hour, minute, timezone }) dari DB.
async function getCutOffSetting() {
  const setting = await db.setting.findUnique({ where: { key: 'cut_off_time' } });
  if (!setting) return null;
  const value = setting.value as { hour?: number; minute?: number; timezone?: string } | null;
  if (!value || typeof value.hour !== 'number' || typeof value.minute !== 'number') return null;
  return value;
}

// Apakah sekarang (di timezone pengaturan) sudah lewat jam cut-off hari ini?
function isPastCutOff(cutOff: {
  hour?: number | undefined;
  minute?: number | undefined;
  timezone?: string | undefined;
}): boolean {
  const tz = cutOff.timezone ?? 'Asia/Jakarta';
  const hour = cutOff.hour ?? 0;
  const minute = cutOff.minute ?? 0;
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    timeZone: tz,
    hour12: false,
    hour: 'numeric',
    minute: 'numeric',
  };
  const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(now);
  let nowHour = 0;
  let nowMinute = 0;
  for (const part of parts) {
    if (part.type === 'hour') nowHour = Number(part.value);
    if (part.type === 'minute') nowMinute = Number(part.value);
  }
  const nowMinutes = nowHour * 60 + nowMinute;
  const cutOffMinutes = hour * 60 + minute;
  return nowMinutes >= cutOffMinutes;
}

// ---- POST /api/v1/orders (USER: pilih paket + hari; total dihitung server) ----
app.post(
  '/orders',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id: userId } = c.get('user');

    const validation = validateBody(OrderCreateSchema, await parseJson(c));
    if (!validation.ok) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: validation.message } }, 400);
    }
    const input = validation.data;

    // Alamat wajib sebelum checkout (U-02).
    const address = await db.address.findFirst({ where: { userId, isDefault: true } });
    if (!address) {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Alamat wajib diisi sebelum checkout' } },
        409,
      );
    }

    // Tolak jika lewat cut-off (U-06 batas waktu pemesanan).
    const cutOff = await getCutOffSetting();
    if (cutOff && isPastCutOff(cutOff)) {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Pesanan ditolak: sudah melewati jam cut-off untuk hari ini',
          },
        },
        409,
      );
    }

    // Ongkir: jarak garis lurus depot → alamat user (bukan jarak jalan).
    // Dihitung server sekali per order, lalu dibekukan per OrderDay (per sesi).
    const quote = quoteDelivery({
      config: await loadDeliveryConfig(),
      latitude: address.latitude,
      longitude: address.longitude,
    });
    if (!quote.ok) {
      if (quote.reason === 'NO_DEPOT') {
        // Salah konfigurasi server; jangan bocorkan detail ke client.
        console.error('DEPOT_SETTING_MISSING: setting depot belum lengkap saat POST /orders');
        return c.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
          500,
        );
      }
      if (quote.reason === 'NO_COORDINATES') {
        return c.json(
          {
            error: {
              code: 'CONFLICT',
              message:
                'Alamat belum memiliki koordinat yang valid. Perbarui alamat terlebih dahulu',
            },
          },
          409,
        );
      }
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: `Alamat di luar jangkauan pengantaran (maks ${quote.maxRadiusKm} km)`,
          },
        },
        409,
      );
    }
    const deliveryFeePerDay = quote.fee;

    // Validasi paket published dan ada.
    const pkg = await db.weeklyPackage.findUnique({
      where: { id: input.weeklyPackageId },
      include: {
        packageDays: {
          include: { packageItems: true },
        },
      },
    });
    if (!pkg) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Paket mingguan tidak ditemukan' } },
        404,
      );
    }
    if (!pkg.isPublished) {
      return c.json(
        { error: { code: 'FORBIDDEN', message: 'Paket tidak tersedia untuk dipesan' } },
        403,
      );
    }

    // Validasi hari/sesi yang dipilih ada di paket, dan hitung total dari SERVER (P-03).
    const now = new Date();
    const weekStart = new Date(pkg.weekStart);
    const weekEnd = new Date(pkg.weekEnd);
    if (now < weekStart || now > weekEnd) {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Paket tidak berlaku untuk minggu ini' } },
        409,
      );
    }

    // Key paket per (hari, sesi).
    const dayMap = new Map<string, typeof pkg.packageDays[0]>();
    for (const day of pkg.packageDays) {
      dayMap.set(`${day.dayOfWeek}-${day.mealSlot}`, day);
    }

    const orderDaysInput: Array<{
      dayOfWeek: number;
      mealSlot: MealSlot;
      quantity: number;
      dayPrice: number;
      deliveryFee: number;
    }> = [];
    let totalAmount = 0;
    for (const day of input.days) {
      const key = `${day.dayOfWeek}-${day.mealSlot}`;
      const pkgDay = dayMap.get(key);
      if (!pkgDay) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: `Hari ${day.dayOfWeek} sesi ${day.mealSlot} tidak tersedia dalam paket ini`,
            },
          },
          400,
        );
      }
      // Tolak paket lama yang harga sesinya masih 0 (hasil backfill migrasi).
      if (pkgDay.price <= 0) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: `Harga sesi ${day.mealSlot} hari ${day.dayOfWeek} belum ditetapkan`,
            },
          },
          400,
        );
      }

      // dayPrice = harga sesi paket + jumlah item (dihitung server, bukan dari klien).
      let itemsPrice = 0;
      for (const item of pkgDay.packageItems) {
        itemsPrice += item.itemPrice;
      }
      const dayPrice = pkgDay.price + itemsPrice;
      // Jumlah box per sesi (default 1 bila klien tidak mengirim).
      const quantity = day.quantity ?? 1;
      // Total pesanan = (harga per box x jumlah box) + ongkir sesi.
      // Ongkir TIDAK dikali jumlah box: satu sesi = satu kali antar.
      totalAmount += dayPrice * quantity + deliveryFeePerDay;
      orderDaysInput.push({
        dayOfWeek: day.dayOfWeek,
        mealSlot: day.mealSlot,
        quantity,
        dayPrice,
        deliveryFee: deliveryFeePerDay,
      });
    }
    const totalDeliveryFee = deliveryFeePerDay * orderDaysInput.length;

    const order = await db.$transaction(async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          userId,
          weeklyPackageId: input.weeklyPackageId,
          status: 'PENDING_PAYMENT',
          totalAmount,
          deliveryFee: totalDeliveryFee,
          weekStart: new Date(pkg.weekStart),
          weekEnd: new Date(pkg.weekEnd),
          orderDays: {
            create: orderDaysInput.map((od) => ({
              dayOfWeek: od.dayOfWeek,
              mealSlot: od.mealSlot,
              quantity: od.quantity,
              status: 'SCHEDULED',
              dayPrice: od.dayPrice,
              deliveryFee: od.deliveryFee,
            })),
          },
        },
        include: { orderDays: { orderBy: [{ dayOfWeek: 'asc' }, { mealSlot: 'asc' }] } },
      });
      return {
        ...createdOrder,
        weekStart: createdOrder.weekStart.toISOString(),
        weekEnd: createdOrder.weekEnd.toISOString(),
        createdAt: createdOrder.createdAt.toISOString(),
        updatedAt: createdOrder.updatedAt.toISOString(),
      };
    });

    return c.json(OrderResponseSchema.parse(order), 201);
  },
);

// ---- GET /api/v1/orders (USER: riwayat milik sendiri) ----
app.get(
  '/orders',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id: userId } = c.get('user');
    const orders = await db.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        orderDays: { orderBy: { dayOfWeek: 'asc' } },
        payment: true,
      },
    });
    return c.json(orders, 200);
  },
);

// ---- GET /api/v1/orders/:id (USER: hanya milik sendiri; 404 jika bukan milik user) ----
app.get(
  '/orders/:id',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id } = c.req.param();
    const { id: userId } = c.get('user');

    const order = await db.order.findUnique({
      where: { id, userId },
      include: {
        orderDays: { orderBy: { dayOfWeek: 'asc' } },
        payment: true,
      },
    });
    if (!order) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } },
        404,
      );
    }
    return c.json(order, 200);
  },
);

// ---- PUT /api/v1/orders/:id/days/:dayId/note (USER: catatan per hari maks 200 char) ----
app.put(
  '/orders/:id/days/:dayId/note',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id, dayId } = c.req.param();
    const { id: userId } = c.get('user');

    const validation = validateBody(OrderNoteSchema, await parseJson(c));
    if (!validation.ok) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: validation.message } }, 400);
    }
    const input = validation.data;

    // Kepemilikan order (IDOR -> 404, tidak bocorkan keberadaan order orang lain).
    const order = await db.order.findUnique({
      where: { id, userId },
      select: { id: true },
    });
    if (!order) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } },
        404,
      );
    }

    // OrderDay harus milik order tsb.
    const orderDay = await db.orderDay.findUnique({
      where: { id: dayId },
      select: { id: true, orderId: true, status: true },
    });
    if (!orderDay || orderDay.orderId !== order.id) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Hari pesanan tidak ditemukan' } },
        404,
      );
    }

    const note = sanitizeNote(input.note);
    const updated = await db.orderDay.update({
      where: { id: dayId },
      data: { note },
    });

    return c.json({ id: updated.id, note: updated.note }, 200);
  },
);

export default app;
export { app };