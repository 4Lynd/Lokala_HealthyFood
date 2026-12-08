import { Hono } from 'hono';
import { z } from 'zod';
import { Prisma } from '@lokala/db';
import {
  SettingsPatchSchema,
  DELIVERY_SETTING_DEFAULTS,
  SETTING_VALUE_SCHEMAS,
  FREE_DELIVERY_RADIUS_KM_KEY,
  DELIVERY_FEE_PER_KM_KEY,
  MAX_DELIVERY_RADIUS_KM_KEY,
  MEAL_SLOT_WINDOWS_KEY,
  MEAL_SLOT_WINDOWS_DEFAULT,
  ORDER_CUTOFF_HOURS_KEY,
  ORDER_CUTOFF_HOURS_DEFAULT,
  CANCELLATION_WINDOW_HOURS_KEY,
  CANCELLATION_WINDOW_HOURS_DEFAULT,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';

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

// Validasi seluruh body PATCH sebelum transaksi dimulai, supaya nilai salah
// dibalas 400 VALIDATION_ERROR (bukan 500 dari dalam transaksi).
function validateSettingsBody(
  body: Record<string, unknown>,
): { ok: true; entries: Array<{ key: string; value: unknown }> } | { ok: false; message: string } {
  const entries: Array<{ key: string; value: unknown }> = [];
  for (const [key, value] of Object.entries(body)) {
    const deliverySchema = SETTING_VALUE_SCHEMAS[key];
    if (deliverySchema) {
      const parsed = deliverySchema.safeParse(value);
      if (!parsed.success) {
        const reason = parsed.error.issues[0]?.message ?? 'Input tidak valid';
        return { ok: false, message: `${key}: ${reason}` };
      }
      entries.push({ key, value: parsed.data });
      continue;
    }
    const validation = validateBody(SettingsPatchSchema, { key, value });
    if (!validation.ok) {
      return { ok: false, message: `${key}: ${validation.message}` };
    }
    entries.push({ key, value });
  }
  return { ok: true, entries };
}

async function parseJson(c: { req: { json: () => unknown } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

app.onError((err, c) => {
  return c.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
    500,
  );
});

// ---- GET /api/v1/admin/settings (ADMIN: ambil semua setting) ----
app.get(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const settings = await db.setting.findMany({
      orderBy: { key: 'asc' },
    });
    // Kembalikan sebagai object { [key]: value } untuk kemudahan frontend
    const result: Record<string, unknown> = {};
    for (const s of settings) {
      result[s.key] = s.value;
    }
    // Setting ongkir selalu ada di respons walau barisnya belum dibuat di DB,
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
    return c.json(result, 200);
  },
);

// ---- PATCH /api/v1/admin/settings (ADMIN: update satu atau banyak setting) ----
app.patch(
  '/admin/settings',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const body = await parseJson(c);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Body harus berupa object' } },
        400,
      );
    }

    const validation = validateSettingsBody(body as Record<string, unknown>);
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
        const oldValues = existing ? existing.value : undefined;

        // null dipakai untuk setting opsional yang dikosongkan
        // (max_delivery_radius_km = tanpa batas) dan disimpan sebagai JSON null.
        const jsonValue =
          value === null ? Prisma.JsonNull : (value as Prisma.InputJsonValue);

        const setting = await tx.setting.upsert({
          where: { key },
          update: { value: jsonValue, updatedBy: userId },
          create: { key, value: jsonValue, description: null, updatedBy: userId },
        });

        const auditOldValues = oldValues === null ? undefined : oldValues;
        const auditNewValues = value === null ? undefined : value;

        await tx.auditLog.create({
          data: {
            userId,
            action: 'SETTINGS_UPDATE',
            entityType: 'Setting',
            entityId: setting.id,
            ...(auditOldValues !== undefined && { oldValues: auditOldValues }),
            ...(auditNewValues !== undefined && { newValues: auditNewValues }),
          },
        });

        updateResults.push({ key, value: setting.value });
      }
    });

    return c.json(updateResults, 200);
  },
);

export default app;
export { app };