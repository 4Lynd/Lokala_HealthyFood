import { createRoute } from '@hono/zod-openapi';
import { AddressInputSchema, AddressResponseSchema } from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { resolveCoordinates } from '../../lib/geocoding';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

function sanitizeAddressNote(note: string | null | undefined): string | null {
  if (note === null || note === undefined) return null;
  const cleaned = note
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  return cleaned.slice(0, 200) || null;
}

const getAddressRoute = createRoute({
  method: 'get',
  path: '/me/address',
  tags: ['Address'],
  summary: 'Ambil alamat default user saat ini',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  responses: {
    200: {
      description: 'Alamat default user',
      content: {
        'application/json': {
          schema: AddressResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Alamat belum diatur'),
  },
});

// ---- GET /api/v1/me/address (USER: baca alamat default milik sendiri) ----
app.openapi(getAddressRoute, async (c) => {
  const { id: userId } = c.get('user');
  const address = await db.address.findFirst({ where: { userId, isDefault: true } });
  if (!address) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Alamat belum diatur' } },
      404,
    );
  }
  return c.json(
    AddressResponseSchema.parse({
      ...address,
      createdAt: address.createdAt.toISOString(),
      updatedAt: address.updatedAt.toISOString(),
    }),
    200,
  );
});

const upsertAddressRoute = createRoute({
  method: 'put',
  path: '/me/address',
  tags: ['Address'],
  summary: 'Simpan atau perbarui alamat default user',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AddressInputSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Alamat berhasil disimpan',
      content: {
        'application/json': {
          schema: AddressResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- PUT /api/v1/me/address (USER: simpan alamat + koordinat pin/geocode + catatan) ----
app.openapi(upsertAddressRoute, async (c) => {
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

  // Gunakan titik koordinat pin peta pilihan user bila dikirim; di produksi tolak bila kosong.
  const resolved = await resolveCoordinates(
    { latitude: input.latitude, longitude: input.longitude },
    `${input.street}, ${input.city}, ${input.postalCode}`,
    'Titik pin lokasi pada peta wajib dipilih',
  );
  if (!resolved.ok) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: resolved.message } },
      400,
    );
  }
  const coords = {
    latitude: resolved.latitude,
    longitude: resolved.longitude,
  };

  const sanitizedNote = sanitizeAddressNote(input.note);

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
        note: sanitizedNote,
        latitude: coords.latitude,
        longitude: coords.longitude,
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
        note: sanitizedNote,
        latitude: coords.latitude,
        longitude: coords.longitude,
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
});

export default app;
export { app };