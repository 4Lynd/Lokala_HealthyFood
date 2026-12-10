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
  SETTING_VALUE_SCHEMAS,
  SettingsPatchSchema,
  ZONE_SECTOR_COUNT_DEFAULT,
  ZONE_SECTOR_COUNT_KEY,
} from '@lokala/shared';
import { db } from '../../lib/db';
import { loadDeliveryConfig, quoteDelivery } from '../../lib/delivery';
import { geocodingProvider } from '../../lib/geocoding';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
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

// Validasi seluruh body PATCH sebelum transaksi dimulai, supaya nilai salah
// dibalas 400 VALIDATION_ERROR (bukan 500 dari dalam transaksi).
function validateSettingsBody(
  body: Record<string, unknown>,
): { ok: true; entries: Array<{ key: string; value: unknown }> } | { ok: false; message: string } {
  const entries: Array<{ key: string; value: unknown }> = [];
  for (const [key, value] of Object.entries(body)) {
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

      const auditOld =
        oldValue === undefined || oldValue === null ? undefined : toPrismaJsonValue(oldValue);
      const auditNew = value === null ? undefined : jsonValue;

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

export default app;
export { app };
