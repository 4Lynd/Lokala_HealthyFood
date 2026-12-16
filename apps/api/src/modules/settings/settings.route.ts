import { createRoute, z } from '@hono/zod-openapi';
import { Prisma } from '@lokala/db';
import { DELIVERY_FEE_BOUNDARY_EPSILON_KM } from '@lokala/routing';
import {
  AdminDeliveryQuoteRequestSchema,
  AdminDeliveryQuoteResponseSchema,
  CANCELLATION_WINDOW_HOURS_DEFAULT,
  CANCELLATION_WINDOW_HOURS_KEY,
  DEFAULT_COURIER_CAPACITY_DEFAULT,
  DEFAULT_COURIER_CAPACITY_KEY,
  DELIVERY_FEE_PER_KM_KEY,
  DELIVERY_SETTING_DEFAULTS,
  FREE_DELIVERY_RADIUS_KM_KEY,
  MAX_DELIVERY_RADIUS_KM_KEY,
  MEAL_SLOT_WINDOWS_DEFAULT,
  MEAL_SLOT_WINDOWS_KEY,
  ORDER_CUTOFF_HOURS_DEFAULT,
  ORDER_CUTOFF_HOURS_KEY,
  PAYMENT_BANK_ACCOUNT_KEY,
  PAYMENT_QRIS_IMAGE_KEY,
  PaymentBankAccountSettingSchema,
  PaymentQrisSettingResponseSchema,
  SETTING_VALUE_SCHEMAS,
  SettingsPatchSchema,
  ZONE_SECTOR_COUNT_DEFAULT,
  ZONE_SECTOR_COUNT_KEY,
} from '@lokala/shared';
import { db } from '../../lib/db';
import { loadDeliveryConfig, quoteDelivery } from '../../lib/delivery';
import { geocodingProvider } from '../../lib/geocoding';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import {
  deletePaymentQrisFile,
  readPaymentQrisFile,
  savePaymentQrisFile,
  validatePaymentImageFile,
} from '../../lib/payment-proof-storage';
import { maskAccountNumber, StoredQrisSettingValueSchema } from '../../lib/payment-service';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

export const AdminSettingsMapResponseSchema = z.record(z.string(), z.unknown());

export const AdminSettingsPatchBodySchema = z.record(z.string(), z.unknown());

export const AdminSettingsUpdatedItemSchema = z.object({
  key: z.string(),
  value: z.unknown(),
});

export const AdminSettingsPatchResponseSchema = z.array(AdminSettingsUpdatedItemSchema);

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

function toNestedPrismaJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toNestedPrismaJsonValue(item));
  }
  if (typeof value === 'object') {
    const record: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        record[k] = toNestedPrismaJsonValue(v);
      }
    }
    return record;
  }
  return String(value);
}

function toPrismaJsonValue(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  const nested = toNestedPrismaJsonValue(value);
  return nested === null ? Prisma.JsonNull : nested;
}

function sanitizeSettingForAuditLog(key: string, raw: unknown): unknown {
  if (key === PAYMENT_BANK_ACCOUNT_KEY) {
    const parsed = PaymentBankAccountSettingSchema.safeParse(raw);
    if (parsed.success && parsed.data !== null) {
      return {
        bankName: parsed.data.bankName,
        accountNumber: maskAccountNumber(parsed.data.accountNumber),
        accountHolderName: parsed.data.accountHolderName,
      };
    }
  }
  return raw;
}

function presentQrisSetting(raw: unknown) {
  const parsed = StoredQrisSettingValueSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      configured: false,
      uploadedAt: null,
      imageUrl: null,
    };
  }
  return {
    configured: true,
    uploadedAt: parsed.data.uploadedAt,
    imageUrl: '/api/v1/admin/settings/qris',
  };
}

// Validasi seluruh body PATCH sebelum transaksi dimulai, supaya nilai salah
// dibalas 400 VALIDATION_ERROR (bukan 500 dari dalam transaksi).
function validateSettingsBody(
  body: Record<string, unknown>,
): { ok: true; entries: Array<{ key: string; value: unknown }> } | { ok: false; message: string } {
  const entries: Array<{ key: string; value: unknown }> = [];
  for (const [key, value] of Object.entries(body)) {
    if (key === PAYMENT_QRIS_IMAGE_KEY) {
      return {
        ok: false,
        message: `${PAYMENT_QRIS_IMAGE_KEY}: Gunakan endpoint unggah gambar QRIS untuk memperbarui gambar QRIS`,
      };
    }
    const knownSchema = SETTING_VALUE_SCHEMAS[key];
    if (knownSchema) {
      const parsed = knownSchema.safeParse(value);
      if (!parsed.success) {
        const reason = parsed.error.issues[0]?.message ?? 'Input tidak valid';
        return { ok: false, message: `${key}: ${reason}` };
      }
      entries.push({ key, value: parsed.data });
      continue;
    }
    const validation = SettingsPatchSchema.safeParse({ key, value });
    if (!validation.success) {
      const reason = validation.error.issues[0]?.message ?? 'Input tidak valid';
      return { ok: false, message: `${key}: ${reason}` };
    }
    entries.push({ key, value });
  }
  return { ok: true, entries };
}

const getAdminSettingsRoute = createRoute({
  method: 'get',
  path: '/admin/settings',
  tags: ['Settings'],
  summary: 'Ambil semua pengaturan sistem (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Peta kunci pengaturan sistem beserta nilai default aktif',
      content: {
        'application/json': {
          schema: AdminSettingsMapResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /api/v1/admin/settings (ADMIN: ambil semua setting) ----
app.openapi(getAdminSettingsRoute, async (c) => {
  const settings = await db.setting.findMany({
    orderBy: { key: 'asc' },
  });
  // Kembalikan sebagai object { [key]: value } untuk kemudahan frontend
  const result: Record<string, unknown> = {};
  for (const s of settings) {
    result[s.key] = s.value;
  }
  // Setting ongkir & jadwal selalu ada di respons walau barisnya belum dibuat di DB,
  // supaya admin melihat nilai default yang benar-benar dipakai server.
  if (typeof result[FREE_DELIVERY_RADIUS_KM_KEY] !== 'number') {
    result[FREE_DELIVERY_RADIUS_KM_KEY] = DELIVERY_SETTING_DEFAULTS.freeRadiusKm;
  }
  if (typeof result[DELIVERY_FEE_PER_KM_KEY] !== 'number') {
    result[DELIVERY_FEE_PER_KM_KEY] = DELIVERY_SETTING_DEFAULTS.feePerKm;
  }
  if (!(MAX_DELIVERY_RADIUS_KM_KEY in result)) {
    result[MAX_DELIVERY_RADIUS_KM_KEY] = DELIVERY_SETTING_DEFAULTS.maxRadiusKm;
  }
  if (!(MEAL_SLOT_WINDOWS_KEY in result)) {
    result[MEAL_SLOT_WINDOWS_KEY] = MEAL_SLOT_WINDOWS_DEFAULT;
  }
  if (typeof result[ORDER_CUTOFF_HOURS_KEY] !== 'number') {
    result[ORDER_CUTOFF_HOURS_KEY] = ORDER_CUTOFF_HOURS_DEFAULT;
  }
  if (typeof result[CANCELLATION_WINDOW_HOURS_KEY] !== 'number') {
    result[CANCELLATION_WINDOW_HOURS_KEY] = CANCELLATION_WINDOW_HOURS_DEFAULT;
  }
  if (typeof result[DEFAULT_COURIER_CAPACITY_KEY] !== 'number') {
    result[DEFAULT_COURIER_CAPACITY_KEY] = DEFAULT_COURIER_CAPACITY_DEFAULT;
  }
  if (result[ZONE_SECTOR_COUNT_KEY] !== 4 && result[ZONE_SECTOR_COUNT_KEY] !== 8) {
    result[ZONE_SECTOR_COUNT_KEY] = ZONE_SECTOR_COUNT_DEFAULT;
  }
  const parsedBank = PaymentBankAccountSettingSchema.safeParse(result[PAYMENT_BANK_ACCOUNT_KEY]);
  result[PAYMENT_BANK_ACCOUNT_KEY] = parsedBank.success ? parsedBank.data : null;
  // Jangan pernah mengirimkan nama file / path disk gambar QRIS ke klien.
  result[PAYMENT_QRIS_IMAGE_KEY] = presentQrisSetting(result[PAYMENT_QRIS_IMAGE_KEY]);
  return c.json(result, 200);
});

const patchAdminSettingsRoute = createRoute({
  method: 'patch',
  path: '/admin/settings',
  tags: ['Settings'],
  summary: 'Perbarui satu atau beberapa pengaturan sistem (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminSettingsPatchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Daftar pengaturan yang berhasil diperbarui',
      content: {
        'application/json': {
          schema: AdminSettingsPatchResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input pengaturan tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- PATCH /api/v1/admin/settings (ADMIN: update satu atau banyak setting) ----
app.openapi(patchAdminSettingsRoute, async (c) => {
  const body = c.req.valid('json');

  const validation = validateSettingsBody(body);
  if (!validation.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.message } },
      400,
    );
  }

  const { id: userId } = c.get('user');
  const updateResults: Array<{ key: string; value: unknown }> = [];

  await db.$transaction(async (tx) => {
    for (const { key, value } of validation.entries) {
      const existing = await tx.setting.findUnique({ where: { key } });
      const oldValue = existing ? existing.value : undefined;

      // null dipakai untuk setting opsional yang dikosongkan
      // (max_delivery_radius_km = tanpa batas) dan disimpan sebagai JSON null.
      const jsonValue = toPrismaJsonValue(value);

      const setting = await tx.setting.upsert({
        where: { key },
        update: { value: jsonValue, updatedBy: userId },
        create: { key, value: jsonValue, description: null, updatedBy: userId },
      });

      const safeOld = sanitizeSettingForAuditLog(key, oldValue);
      const safeNew = sanitizeSettingForAuditLog(key, value);

      const auditOld =
        safeOld === undefined || safeOld === null ? undefined : toPrismaJsonValue(safeOld);
      const auditNew = safeNew === null ? undefined : toPrismaJsonValue(safeNew);

      await tx.auditLog.create({
        data: {
          userId,
          action: 'SETTINGS_UPDATE',
          entityType: 'Setting',
          entityId: setting.id,
          ...(auditOld !== undefined && auditOld !== Prisma.JsonNull ? { oldValues: auditOld } : {}),
          ...(auditNew !== undefined && auditNew !== Prisma.JsonNull ? { newValues: auditNew } : {}),
        },
      });

      updateResults.push({ key, value: setting.value });
    }
  });

  return c.json(updateResults, 200);
});

const postDeliveryQuoteRoute = createRoute({
  method: 'post',
  path: '/admin/settings/delivery-quote',
  tags: ['Settings'],
  summary: 'Simulasi jarak lurus dari dapur dan ongkir per sesi otomatis (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminDeliveryQuoteRequestSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Hasil kalkulasi jarak lurus dari lokasi dapur dan ongkir per sesi',
      content: {
        'application/json': {
          schema: AdminDeliveryQuoteResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Koordinat atau alamat simulasi tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    409: jsonErrorResponse('Titik dapur (depot) belum diatur'),
  },
});

// ---- POST /api/v1/admin/settings/delivery-quote (ADMIN: uji kalkulasi jarak & ongkir) ----
app.openapi(postDeliveryQuoteRoute, async (c) => {
  const input = c.req.valid('json');
  const config = await loadDeliveryConfig();
  if (!config) {
    return c.json(
      {
        error: {
          code: 'CONFLICT',
          message: 'Setting titik dapur (depot) belum diatur. Simpan lokasi dapur terlebih dahulu.',
        },
      },
      409,
    );
  }

  let targetLatitude: number;
  let targetLongitude: number;
  let resolvedFromAddress = false;

  if (input.latitude !== undefined && input.longitude !== undefined) {
    targetLatitude = Number(input.latitude.toFixed(6));
    targetLongitude = Number(input.longitude.toFixed(6));
  } else {
    const geocoded = await geocodingProvider.geocode(input.address ?? '');
    targetLatitude = Number(geocoded.latitude.toFixed(6));
    targetLongitude = Number(geocoded.longitude.toFixed(6));
    resolvedFromAddress = true;
  }

  const quote = quoteDelivery({
    config,
    latitude: targetLatitude,
    longitude: targetLongitude,
  });

  if (!quote.ok && (quote.reason === 'NO_COORDINATES' || quote.reason === 'NO_DEPOT')) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Koordinat lokasi simulasi tidak valid',
        },
      },
      400,
    );
  }

  const rawDistance = quote.distanceKm;
  const rawExcess = rawDistance - config.freeRadiusKm;
  const billableExtraKm =
    rawExcess <= DELIVERY_FEE_BOUNDARY_EPSILON_KM
      ? 0
      : Math.ceil(rawExcess - DELIVERY_FEE_BOUNDARY_EPSILON_KM);

  const payload = AdminDeliveryQuoteResponseSchema.parse({
    targetLatitude,
    targetLongitude,
    resolvedFromAddress,
    depotLatitude: config.depotLat,
    depotLongitude: config.depotLng,
    distanceKm: Number(rawDistance.toFixed(3)),
    billableExtraKm,
    freeRadiusKm: config.freeRadiusKm,
    feePerKm: config.feePerKm,
    maxRadiusKm: config.maxRadiusKm,
    inRange: quote.ok,
    deliveryFee: quote.ok ? quote.fee : null,
  });

  return c.json(payload, 200);
});

const uploadQrisSettingRoute = createRoute({
  method: 'post',
  path: '/admin/settings/qris',
  tags: ['Settings'],
  summary: 'Unggah gambar QRIS DANA Bisnis untuk pembayaran manual (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Gambar QRIS DANA Bisnis berhasil diunggah',
      content: {
        'application/json': {
          schema: PaymentQrisSettingResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('File gambar QRIS tidak valid atau melebihi 5 MB'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(uploadQrisSettingRoute, async (c) => {
  const { id: adminId } = c.get('user');
  const formData = await c.req.formData().catch(() => null);
  const rawEntry = formData?.get('qris') ?? formData?.get('photo');
  if (!(rawEntry instanceof File)) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Gambar QRIS wajib diunggah berupa file gambar',
        },
      },
      400,
    );
  }

  const validated = await validatePaymentImageFile(rawEntry, 'File gambar QRIS kosong');
  if (!validated.ok) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: validated.message } }, 400);
  }

  const fileName = await savePaymentQrisFile(validated.type, validated.bytes);
  const uploadedAt = new Date().toISOString();
  let previousFileName: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      const existing = await tx.setting.findUnique({
        where: { key: PAYMENT_QRIS_IMAGE_KEY },
      });
      const prevParsed = StoredQrisSettingValueSchema.safeParse(existing?.value);
      if (prevParsed.success) {
        previousFileName = prevParsed.data.fileName;
      }

      const setting = await tx.setting.upsert({
        where: { key: PAYMENT_QRIS_IMAGE_KEY },
        update: {
          value: { fileName, uploadedAt },
          updatedBy: adminId,
        },
        create: {
          key: PAYMENT_QRIS_IMAGE_KEY,
          value: { fileName, uploadedAt },
          description: 'Gambar QRIS DANA Bisnis untuk pembayaran manual',
          updatedBy: adminId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'SETTINGS_UPLOAD_QRIS',
          entityType: 'Setting',
          entityId: setting.id,
          oldValues: { configured: prevParsed.success },
          newValues: { configured: true, uploadedAt },
        },
      });
    });
  } catch (err) {
    await deletePaymentQrisFile(fileName);
    throw err;
  }

  if (previousFileName) {
    await deletePaymentQrisFile(previousFileName);
  }

  return c.json(
    PaymentQrisSettingResponseSchema.parse({
      configured: true,
      uploadedAt,
      imageUrl: '/api/v1/admin/settings/qris',
    }),
    200,
  );
});

const getAdminQrisSettingRoute = createRoute({
  method: 'get',
  path: '/admin/settings/qris',
  tags: ['Settings'],
  summary: 'Lihat gambar QRIS DANA Bisnis aktif (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'File gambar QRIS DANA Bisnis',
      content: {
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Gambar QRIS belum diunggah'),
  },
});

app.openapi(getAdminQrisSettingRoute, async (c) => {
  const row = await db.setting.findUnique({ where: { key: PAYMENT_QRIS_IMAGE_KEY } });
  const parsed = StoredQrisSettingValueSchema.safeParse(row?.value);
  if (!parsed.success) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Gambar QRIS belum diunggah' } }, 404);
  }
  const file = await readPaymentQrisFile(parsed.data.fileName);
  if (!file) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Gambar QRIS tidak ditemukan' } }, 404);
  }
  return c.body(new Uint8Array(file.bytes), 200, {
    'Content-Type': file.type,
    'Cache-Control': 'private, no-store',
  });
});

export default app;
export { app };
