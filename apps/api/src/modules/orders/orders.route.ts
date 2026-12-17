import { createRoute, z } from '@hono/zod-openapi';
import {
  MealSlotSchema,
  OrderCreateSchema,
  OrderDayStatusEnum,
  OrderNoteSchema,
  OrderResponseSchema,
  OrderStatusEnum,
  PaymentMethodEnum,
  PaymentProofSummarySchema,
  PaymentStatusSchema,
  dateToDayOfWeek,
  jakartaDateTimeToUtc,
  orderDayDateString,
  sessionDeadlineUtc,
  isPastDeadline,
  type MealSlot,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { loadDeliveryConfig, quoteDelivery } from '../../lib/delivery';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { serializePaymentProofSummary } from '../../lib/payment-service';
import { loadScheduleSettings } from '../../lib/schedule-settings';

export const OrderDayDetailResponseSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  singleMenuId: z.string().nullable(),
  dayOfWeek: z.number().int(),
  mealSlot: MealSlotSchema,
  quantity: z.number().int(),
  status: OrderDayStatusEnum,
  dayPrice: z.number().int(),
  deliveryFee: z.number().int(),
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const OrderPaymentDetailResponseSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  method: PaymentMethodEnum,
  status: PaymentStatusSchema,
  amount: z.number().int(),
  uniqueCode: z.number().int().nullable(),
  payableAmount: z.number().int(),
  providerRef: z.string().nullable(),
  expiredAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  metadata: z.unknown(),
  hasProof: z.boolean(),
  proofImageUrl: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  latestProof: PaymentProofSummarySchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const OrderDetailResponseSchema = z.object({
  id: z.string(),
  userId: z.string(),
  weeklyPackageId: z.string().nullable(),
  status: OrderStatusEnum,
  totalAmount: z.number().int(),
  deliveryFee: z.number().int(),
  weekStart: z.string(),
  weekEnd: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  orderDays: z.array(OrderDayDetailResponseSchema),
  payment: OrderPaymentDetailResponseSchema.nullable(),
});

export const OrderNoteResponseSchema = z.object({
  id: z.string(),
  note: z.string().nullable(),
});

const OrderIdParamSchema = z.object({
  id: z.string().min(1),
});

const OrderDayParamSchema = z.object({
  id: z.string().min(1),
  dayId: z.string().min(1),
});

function serializeOrderDetail(order: {
  id: string;
  userId: string;
  weeklyPackageId: string | null;
  status: z.infer<typeof OrderStatusEnum>;
  totalAmount: number;
  deliveryFee: number;
  weekStart: Date;
  weekEnd: Date;
  createdAt: Date;
  updatedAt: Date;
  orderDays: Array<{
    id: string;
    orderId: string;
    singleMenuId: string | null;
    dayOfWeek: number;
    mealSlot: 'LUNCH' | 'DINNER';
    quantity: number;
    status: z.infer<typeof OrderDayStatusEnum>;
    dayPrice: number;
    deliveryFee: number;
    note: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  payment: {
    id: string;
    orderId: string;
    method: 'QRIS' | 'VA' | 'BANK_TRANSFER';
    status:
      | 'PENDING'
      | 'AWAITING_VERIFICATION'
      | 'PAID'
      | 'EXPIRED'
      | 'FAILED'
      | 'PARTIALLY_REFUNDED'
      | 'REFUNDED';
    amount: number;
    uniqueCode: number | null;
    providerRef: string | null;
    expiredAt: Date | null;
    paidAt: Date | null;
    metadata: unknown;
    createdAt: Date;
    updatedAt: Date;
    paymentProofs: Array<{
      id: string;
      uploadedAt: Date;
      reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
      rejectionReason: string | null;
      reviewedById: string | null;
      reviewedAt: Date | null;
    }>;
  } | null;
}) {
  const latestProofRow = order.payment?.paymentProofs[0] ?? null;
  const latestProof = latestProofRow ? serializePaymentProofSummary(latestProofRow) : null;
  const rejectionReason =
    latestProof && latestProof.reviewStatus === 'REJECTED'
      ? latestProof.rejectionReason
      : null;

  return {
    id: order.id,
    userId: order.userId,
    weeklyPackageId: order.weeklyPackageId,
    status: order.status,
    totalAmount: order.totalAmount,
    deliveryFee: order.deliveryFee,
    weekStart: order.weekStart.toISOString(),
    weekEnd: order.weekEnd.toISOString(),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    orderDays: order.orderDays.map((od) => ({
      id: od.id,
      orderId: od.orderId,
      singleMenuId: od.singleMenuId,
      dayOfWeek: od.dayOfWeek,
      mealSlot: od.mealSlot,
      quantity: od.quantity,
      status: od.status,
      dayPrice: od.dayPrice,
      deliveryFee: od.deliveryFee,
      note: od.note,
      createdAt: od.createdAt.toISOString(),
      updatedAt: od.updatedAt.toISOString(),
    })),
    payment: order.payment
      ? {
          id: order.payment.id,
          orderId: order.payment.orderId,
          method: order.payment.method,
          status: order.payment.status,
          amount: order.payment.amount,
          uniqueCode: order.payment.uniqueCode,
          payableAmount: order.payment.amount + (order.payment.uniqueCode ?? 0),
          providerRef: order.payment.providerRef,
          expiredAt: order.payment.expiredAt ? order.payment.expiredAt.toISOString() : null,
          paidAt: order.payment.paidAt ? order.payment.paidAt.toISOString() : null,
          metadata: order.payment.metadata,
          hasProof: latestProof !== null,
          proofImageUrl: latestProof ? `/api/v1/orders/${order.id}/payment/proof` : null,
          rejectionReason,
          latestProof,
          createdAt: order.payment.createdAt.toISOString(),
          updatedAt: order.payment.updatedAt.toISOString(),
        }
      : null,
  };
}

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

// Sanitasi catatan: hapus blok script/style (termasuk isinya), hapus tag HTML,
// trim, batasi 200 karakter.
function sanitizeNote(note: string | null | undefined): string | null {
  if (note === null || note === undefined) return null;
  const cleaned = note
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  return cleaned.slice(0, 200) || null;
}

const createOrderRoute = createRoute({
  method: 'post',
  path: '/orders',
  tags: ['Orders'],
  summary: 'Buat pesanan mingguan baru (User)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: OrderCreateSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Pesanan berhasil dibuat',
      content: {
        'application/json': {
          schema: OrderResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid atau hari/sesi tidak tersedia'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak atau paket belum dipublikasikan'),
    404: jsonErrorResponse('Paket mingguan tidak ditemukan'),
    409: jsonErrorResponse('Alamat tidak memenuhi syarat, di luar jangkauan, atau cut-off lewat'),
    500: jsonErrorResponse('Kesalahan konfigurasi server'),
  },
});

// ---- POST /api/v1/orders (USER: pilih paket + hari; total dihitung server) ----
app.openapi(createOrderRoute, async (c) => {
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

  // Alamat wajib sebelum checkout (U-02).
  const address = await db.address.findFirst({ where: { userId, isDefault: true } });
  if (!address) {
    return c.json(
      { error: { code: 'CONFLICT', message: 'Alamat wajib diisi sebelum checkout' } },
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
  const now = new Date();
  const scheduleSettings = await loadScheduleSettings();

  if ('singleMenuId' in input) {
    const singleMenu = await db.singleMenu.findUnique({
      where: { id: input.singleMenuId },
    });
    if (!singleMenu) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Menu makanan tidak ditemukan' } },
        404,
      );
    }
    if (!singleMenu.isPublished) {
      return c.json(
        { error: { code: 'FORBIDDEN', message: 'Menu makanan tidak tersedia untuk dipesan' } },
        403,
      );
    }

    const orderDateUtc = jakartaDateTimeToUtc(input.orderDate, '00:00');
    if (Number.isNaN(orderDateUtc.getTime())) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Tanggal pesanan tidak valid' } },
        400,
      );
    }
    const dayOfWeek = dateToDayOfWeek(input.orderDate);
    if (dayOfWeek < 1 || dayOfWeek > 6) {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Hari Minggu tutup, silakan pilih tanggal Senin sampai Sabtu',
          },
        },
        400,
      );
    }

    const weekStartDateStr = orderDayDateString(
      new Date(orderDateUtc.getTime() - (dayOfWeek - 1) * 24 * 60 * 60 * 1000),
      1,
    );
    const weekStart = jakartaDateTimeToUtc(weekStartDateStr, '00:00');
    const weekEnd = jakartaDateTimeToUtc(orderDayDateString(weekStart, 6), '23:59');

    const orderDeadline = sessionDeadlineUtc({
      weekStart,
      dayOfWeek,
      mealSlot: input.mealSlot,
      windows: scheduleSettings.windows,
      hoursBeforeChefStart: scheduleSettings.orderCutoffHours,
    });
    if (isPastDeadline(now, orderDeadline)) {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: `Pesanan ditolak: batas pemesanan untuk tanggal ${input.orderDate} sesi ${input.mealSlot} sudah lewat`,
          },
        },
        409,
      );
    }

    const quantity = input.quantity ?? 1;
    const dayPrice = singleMenu.price;
    const totalAmount = dayPrice * quantity + deliveryFeePerDay;
    const sanitizedNote = sanitizeNote(input.note);

    const order = await db.$transaction(async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          userId,
          weeklyPackageId: null,
          status: 'PENDING_PAYMENT',
          totalAmount,
          deliveryFee: deliveryFeePerDay,
          weekStart,
          weekEnd,
          orderDays: {
            create: [
              {
                singleMenuId: singleMenu.id,
                dayOfWeek,
                mealSlot: input.mealSlot,
                quantity,
                status: 'SCHEDULED',
                dayPrice,
                deliveryFee: deliveryFeePerDay,
                note: sanitizedNote,
              },
            ],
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
  }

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
  // Pemesanan sebelum weekStart diizinkan (mis. order untuk minggu depan);
  // yang ditolak hanya jika seluruh periode paket sudah berakhir atau cutoff sesi sudah lewat.
  const weekStart = new Date(pkg.weekStart);
  const weekEnd = new Date(pkg.weekEnd);
  if (now > weekEnd) {
    return c.json(
      { error: { code: 'CONFLICT', message: 'Periode paket sudah berakhir' } },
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

  const useFixedWeeklyPricing = pkg.price > 0;
  // Harga per sesi paket mingguan = harga fix / 12 (6 hari x 2 sesi), presisi 2 angka di belakang koma.
  const perSessionExact = useFixedWeeklyPricing
    ? Math.round((pkg.price / 12) * 100) / 100
    : 0;
  const baseFloorPrice = useFixedWeeklyPricing ? Math.floor(perSessionExact) : 0;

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
    if (!useFixedWeeklyPricing && pkgDay.price <= 0) {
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

    // Batas pemesanan (U-06): dihitung N jam sebelum chefStart sesi itu (WIB).
    const orderDeadline = sessionDeadlineUtc({
      weekStart,
      dayOfWeek: day.dayOfWeek,
      mealSlot: day.mealSlot,
      windows: scheduleSettings.windows,
      hoursBeforeChefStart: scheduleSettings.orderCutoffHours,
    });
    if (isPastDeadline(now, orderDeadline)) {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: `Pesanan ditolak: batas pemesanan untuk hari ${day.dayOfWeek} sesi ${day.mealSlot} sudah lewat`,
          },
        },
        409,
      );
    }

    const quantity = day.quantity ?? 1;
    let dayPrice: number;
    if (useFixedWeeklyPricing) {
      dayPrice = Math.round(perSessionExact);
    } else {
      let itemsPrice = 0;
      for (const item of pkgDay.packageItems) {
        itemsPrice += item.itemPrice;
      }
      dayPrice = pkgDay.price + itemsPrice;
    }

    orderDaysInput.push({
      dayOfWeek: day.dayOfWeek,
      mealSlot: day.mealSlot,
      quantity,
      dayPrice,
      deliveryFee: deliveryFeePerDay,
    });
  }

  // Untuk paket mingguan harga fix dengan quantity seragam 1 per sesi,
  // distribusikan sisa pembulatan rupiah agar total makanan tepat = Math.round(perSessionExact * totalBoxes).
  if (useFixedWeeklyPricing && orderDaysInput.every((od) => od.quantity === 1)) {
    const totalBoxes = orderDaysInput.length;
    const targetFoodTotal = Math.round(perSessionExact * totalBoxes);
    const remainder = targetFoodTotal - baseFloorPrice * totalBoxes;
    for (let i = 0; i < orderDaysInput.length; i++) {
      orderDaysInput[i].dayPrice = baseFloorPrice + (i < remainder ? 1 : 0);
    }
  }

  let totalAmount = 0;
  for (const od of orderDaysInput) {
    // Total pesanan = (harga per box x jumlah box) + ongkir sesi.
    // Ongkir TIDAK dikali jumlah box: satu sesi = satu kali antar.
    totalAmount += od.dayPrice * od.quantity + od.deliveryFee;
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
});

const listOrdersRoute = createRoute({
  method: 'get',
  path: '/orders',
  tags: ['Orders'],
  summary: 'Riwayat pesanan milik user',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  responses: {
    200: {
      description: 'Daftar pesanan milik user',
      content: {
        'application/json': {
          schema: z.array(OrderDetailResponseSchema),
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /api/v1/orders (USER: riwayat milik sendiri) ----
app.openapi(listOrdersRoute, async (c) => {
  const { id: userId } = c.get('user');
  const orders = await db.order.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      orderDays: { orderBy: { dayOfWeek: 'asc' } },
      payment: {
        include: {
          paymentProofs: {
            orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
          },
        },
      },
    },
  });
  return c.json(orders.map(serializeOrderDetail), 200);
});

const getOrderRoute = createRoute({
  method: 'get',
  path: '/orders/{id}',
  tags: ['Orders'],
  summary: 'Detail satu pesanan milik user',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Detail pesanan',
      content: {
        'application/json': {
          schema: OrderDetailResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
  },
});

// ---- GET /api/v1/orders/:id (USER: hanya milik sendiri; 404 jika bukan milik user) ----
app.openapi(getOrderRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const order = await db.order.findUnique({
    where: { id, userId },
    include: {
      orderDays: { orderBy: { dayOfWeek: 'asc' } },
      payment: {
        include: {
          paymentProofs: {
            orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
          },
        },
      },
    },
  });
  if (!order) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } },
      404,
    );
  }
  return c.json(serializeOrderDetail(order), 200);
});

const updateOrderNoteRoute = createRoute({
  method: 'put',
  path: '/orders/{id}/days/{dayId}/note',
  tags: ['Orders'],
  summary: 'Simpan atau perbarui catatan per hari/sesi pesanan',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: OrderDayParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: OrderNoteSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Catatan berhasil disimpan',
      content: {
        'application/json': {
          schema: OrderNoteResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan atau hari pesanan tidak ditemukan'),
  },
});

// ---- PUT /api/v1/orders/:id/days/:dayId/note (USER: catatan per hari maks 200 char) ----
app.openapi(updateOrderNoteRoute, async (c) => {
  const { id, dayId } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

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
});

const cancelUnpaidOrderRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/cancel',
  tags: ['Orders'],
  summary: 'Batalkan pesanan yang belum dibayar milik user',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Pesanan berhasil dibatalkan',
      content: {
        'application/json': {
          schema: OrderDetailResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Pesanan tidak dapat dibatalkan'),
  },
});

// ---- POST /api/v1/orders/:id/cancel (USER: batalkan pesanan PENDING_PAYMENT milik sendiri) ----
app.openapi(cancelUnpaidOrderRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const existing = await db.order.findUnique({
    where: { id, userId },
    include: { payment: true },
  });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } },
      404,
    );
  }
  if (existing.status !== 'PENDING_PAYMENT') {
    return c.json(
      {
        error: {
          code: 'CONFLICT',
          message: 'Hanya pesanan yang belum dibayar yang dapat dibatalkan',
        },
      },
      409,
    );
  }

  const updatedOrder = await db.$transaction(async (tx) => {
    const claimed = await tx.order.updateMany({
      where: { id: existing.id, userId, status: 'PENDING_PAYMENT' },
      data: { status: 'CANCELLED' },
    });
    if (claimed.count === 0) {
      return null;
    }

    await tx.orderDay.updateMany({
      where: { orderId: existing.id, status: 'SCHEDULED' },
      data: { status: 'CANCELLED' },
    });

    if (
      existing.payment &&
      (existing.payment.status === 'PENDING' ||
        existing.payment.status === 'AWAITING_VERIFICATION')
    ) {
      const prevPayStatus = existing.payment.status;
      await tx.payment.update({
        where: { id: existing.payment.id },
        data: { status: 'EXPIRED' },
      });
      await tx.statusLog.create({
        data: {
          userId,
          entityType: 'Payment',
          entityId: existing.payment.id,
          oldStatus: prevPayStatus,
          newStatus: 'EXPIRED',
        },
      });
    }

    await tx.statusLog.create({
      data: {
        userId,
        entityType: 'Order',
        entityId: existing.id,
        oldStatus: 'PENDING_PAYMENT',
        newStatus: 'CANCELLED',
      },
    });

    return tx.order.findUnique({
      where: { id: existing.id },
      include: {
        orderDays: { orderBy: { dayOfWeek: 'asc' } },
        payment: {
          include: {
            paymentProofs: {
              orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1,
            },
          },
        },
      },
    });
  });

  if (!updatedOrder) {
    return c.json(
      {
        error: {
          code: 'CONFLICT',
          message: 'Pesanan sudah berubah status dan tidak dapat dibatalkan',
        },
      },
      409,
    );
  }

  return c.json(serializeOrderDetail(updatedOrder), 200);
});

export default app;
export { app };