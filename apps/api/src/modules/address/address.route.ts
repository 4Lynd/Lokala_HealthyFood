import { Hono } from 'hono';
import { z } from 'zod';
import { AddressInputSchema, AddressResponseSchema } from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { geocodingProvider } from '../../lib/geocoding';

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

// ---- PUT /api/v1/me/address (USER: simpan alamat + geocode lat/lng) ----
app.put(
  '/me/address',
  requireAuth,
  requireRole('USER'),
  async (c) => {
    const { id: userId } = c.get('user');

    const validation = validateBody(AddressInputSchema, await parseJson(c));
    if (!validation.ok) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: validation.message } }, 400);
    }
    const input = validation.data;

    // Geocode alamat lewat provider (MockGeocoding untuk dev/test; Google di sisi server pada M5).
    const fullAddress = `${input.street}, ${input.city}, ${input.postalCode}`;
    const geo = await geocodingProvider.geocode(fullAddress);

    // Upsert alamat default user (satu alamat default per user).
    const existing = await db.address.findFirst({ where: { userId, isDefault: true } });

    let address;
    if (existing) {
      address = await db.address.update({
        where: { id: existing.id },
        data: {
          label: input.label,
          street: input.street,
          city: input.city,
          postalCode: input.postalCode,
          latitude: geo.latitude,
          longitude: geo.longitude,
        },
      });
    } else {
      address = await db.address.create({
        data: {
          userId,
          label: input.label,
          street: input.street,
          city: input.city,
          postalCode: input.postalCode,
          latitude: geo.latitude,
          longitude: geo.longitude,
          isDefault: true,
        },
      });
    }

    return c.json(
      AddressResponseSchema.parse({
        ...address,
        createdAt: address.createdAt.toISOString(),
        updatedAt: address.updatedAt.toISOString(),
      }),
      200,
    );
  },
);

export default app;
export { app };