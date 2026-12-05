import { Hono } from 'hono';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { SettingsPatchSchema } from '@lokala/shared';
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

    const { id: userId } = c.get('user');
    const updateResults: Array<{ key: string; value: unknown }> = [];

    await db.$transaction(async (tx) => {
      for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
        const validation = validateBody(
          SettingsPatchSchema,
          { key, value },
        );
        if (!validation.ok) {
          throw new Error(validation.message);
        }

        const existing = await tx.setting.findUnique({ where: { key } });
        const oldValues = existing ? existing.value : undefined;

        const jsonValue = value as Prisma.InputJsonValue;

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