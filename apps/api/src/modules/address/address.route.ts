import { createRoute } from '@hono/zod-openapi';
import { AddressInputSchema, AddressResponseSchema } from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import { geocodingProvider } from '../../lib/geocoding';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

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

// ---- PUT /api/v1/me/address (USER: simpan alamat + geocode lat/lng) ----
app.openapi(upsertAddressRoute, async (c) => {
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');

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
});

export default app;
export { app };