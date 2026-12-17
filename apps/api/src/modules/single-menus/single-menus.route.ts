import { createRoute, z } from '@hono/zod-openapi';
import {
  SingleMenuCreateSchema,
  SingleMenuResponseSchema,
  SingleMenuUpdateSchema,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import {
  deleteMenuPhoto,
  readMenuPhoto,
  saveMenuPhoto,
  validateMenuPhotoFile,
} from '../../lib/menu-photo-storage';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';

const MenuIdParamSchema = z.object({
  id: z.string().min(1),
});

const MenuPhotoParamSchema = z.object({
  filename: z.string().min(1),
});

function serializeSingleMenu(menu: {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imagePath: string | null;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: menu.id,
    name: menu.name,
    description: menu.description,
    price: menu.price,
    imagePath: menu.imagePath,
    isPublished: menu.isPublished,
    createdAt: menu.createdAt.toISOString(),
    updatedAt: menu.updatedAt.toISOString(),
  };
}

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

// ---- GET /api/v1/menu-photos/:filename (Publik untuk tampilkan gambar menu) ----
const getMenuPhotoRoute = createRoute({
  method: 'get',
  path: '/menu-photos/{filename}',
  tags: ['Menus'],
  summary: 'Ambil file foto menu makanan',
  request: { params: MenuPhotoParamSchema },
  responses: {
    200: { description: 'File gambar menu' },
    404: jsonErrorResponse('Foto tidak ditemukan'),
  },
});

app.openapi(getMenuPhotoRoute, async (c) => {
  const { filename } = c.req.valid('param');
  const photo = await readMenuPhoto(filename);
  if (!photo) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Foto tidak ditemukan' } }, 404);
  }
  return new Response(new Uint8Array(photo.bytes), {
    status: 200,
    headers: {
      'Content-Type': photo.type,
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

// ---- GET /api/v1/public/menus (Publik untuk landing page) ----
const listPublicMenusRoute = createRoute({
  method: 'get',
  path: '/public/menus',
  tags: ['Menus'],
  summary: 'Daftar menu makanan sekali pesan yang dipublikasikan (Publik)',
  responses: {
    200: {
      description: 'Daftar menu sekali pesan tersedia',
      content: { 'application/json': { schema: z.array(SingleMenuResponseSchema) } },
    },
  },
});

app.openapi(listPublicMenusRoute, async (c) => {
  const menus = await db.singleMenu.findMany({
    where: { isPublished: true },
    orderBy: { createdAt: 'desc' },
  });
  return c.json(menus.map(serializeSingleMenu), 200);
});

// ---- GET /api/v1/menus (USER: daftar menu sekali pesan yang published) ----
const listPublishedMenusRoute = createRoute({
  method: 'get',
  path: '/menus',
  tags: ['Menus'],
  summary: 'Daftar menu makanan sekali pesan yang dipublikasikan',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'Daftar menu sekali pesan tersedia',
      content: { 'application/json': { schema: z.array(SingleMenuResponseSchema) } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
  },
});

app.openapi(listPublishedMenusRoute, async (c) => {
  const menus = await db.singleMenu.findMany({
    where: { isPublished: true },
    orderBy: { createdAt: 'desc' },
  });
  return c.json(menus.map(serializeSingleMenu), 200);
});

// ---- GET /api/v1/menus/:id (USER: detail menu sekali pesan yang published) ----
const getPublishedMenuRoute = createRoute({
  method: 'get',
  path: '/menus/{id}',
  tags: ['Menus'],
  summary: 'Detail menu makanan sekali pesan',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  request: { params: MenuIdParamSchema },
  responses: {
    200: {
      description: 'Detail menu sekali pesan',
      content: { 'application/json': { schema: SingleMenuResponseSchema } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    404: jsonErrorResponse('Menu tidak ditemukan'),
  },
});

app.openapi(getPublishedMenuRoute, async (c) => {
  const { id } = c.req.valid('param');
  const menu = await db.singleMenu.findFirst({
    where: { id, isPublished: true },
  });
  if (!menu) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu tidak ditemukan' } }, 404);
  }
  return c.json(serializeSingleMenu(menu), 200);
});

// ---- GET /api/v1/admin/menus (ADMIN) ----
const adminListMenusRoute = createRoute({
  method: 'get',
  path: '/admin/menus',
  tags: ['Admin Menus'],
  summary: 'Daftar seluruh menu sekali pesan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Daftar seluruh menu sekali pesan',
      content: { 'application/json': { schema: z.array(SingleMenuResponseSchema) } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(adminListMenusRoute, async (c) => {
  const menus = await db.singleMenu.findMany({
    orderBy: { createdAt: 'desc' },
  });
  return c.json(menus.map(serializeSingleMenu), 200);
});

// ---- POST /api/v1/admin/menus (ADMIN) ----
const adminCreateMenuRoute = createRoute({
  method: 'post',
  path: '/admin/menus',
  tags: ['Admin Menus'],
  summary: 'Buat menu sekali pesan baru (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: SingleMenuCreateSchema } },
    },
  },
  responses: {
    201: {
      description: 'Menu berhasil dibuat',
      content: { 'application/json': { schema: SingleMenuResponseSchema } },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

app.openapi(adminCreateMenuRoute, async (c) => {
  const user = c.get('user');
  const input = c.req.valid('json');
  const menu = await db.singleMenu.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      isPublished: input.isPublished ?? false,
    },
  });
  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'CREATE_SINGLE_MENU',
      entityType: 'SingleMenu',
      entityId: menu.id,
      newValues: { name: menu.name, price: menu.price },
    },
  });
  return c.json(serializeSingleMenu(menu), 201);
});

// ---- PATCH /api/v1/admin/menus/:id (ADMIN) ----
const adminUpdateMenuRoute = createRoute({
  method: 'patch',
  path: '/admin/menus/{id}',
  tags: ['Admin Menus'],
  summary: 'Perbarui menu sekali pesan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: MenuIdParamSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: SingleMenuUpdateSchema } },
    },
  },
  responses: {
    200: {
      description: 'Menu berhasil diperbarui',
      content: { 'application/json': { schema: SingleMenuResponseSchema } },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Menu tidak ditemukan'),
  },
});

app.openapi(adminUpdateMenuRoute, async (c) => {
  const user = c.get('user');
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');

  const existing = await db.singleMenu.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu tidak ditemukan' } }, 404);
  }

  const menu = await db.singleMenu.update({
    where: { id },
    data: {
      name: input.name ?? existing.name,
      description: input.description !== undefined ? input.description : existing.description,
      price: input.price ?? existing.price,
      isPublished: input.isPublished !== undefined ? input.isPublished : existing.isPublished,
    },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'UPDATE_SINGLE_MENU',
      entityType: 'SingleMenu',
      entityId: menu.id,
      newValues: { name: menu.name, price: menu.price, isPublished: menu.isPublished },
    },
  });

  return c.json(serializeSingleMenu(menu), 200);
});

// ---- DELETE /api/v1/admin/menus/:id (ADMIN) ----
const adminDeleteMenuRoute = createRoute({
  method: 'delete',
  path: '/admin/menus/{id}',
  tags: ['Admin Menus'],
  summary: 'Hapus menu sekali pesan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: { params: MenuIdParamSchema },
  responses: {
    200: {
      description: 'Menu berhasil dihapus',
      content: { 'application/json': { schema: z.object({ message: z.string() }) } },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Menu tidak ditemukan'),
  },
});

app.openapi(adminDeleteMenuRoute, async (c) => {
  const user = c.get('user');
  const { id } = c.req.valid('param');
  const existing = await db.singleMenu.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu tidak ditemukan' } }, 404);
  }

  await db.singleMenu.delete({ where: { id } });
  await deleteMenuPhoto(existing.imagePath);
  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'DELETE_SINGLE_MENU',
      entityType: 'SingleMenu',
      entityId: id,
    },
  });
  return c.json({ message: 'Menu berhasil dihapus' }, 200);
});

// ---- POST /api/v1/admin/menus/:id/photo (ADMIN) ----
const adminUploadMenuPhotoRoute = createRoute({
  method: 'post',
  path: '/admin/menus/{id}/photo',
  tags: ['Admin Menus'],
  summary: 'Unggah foto menu sekali pesan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: { params: MenuIdParamSchema },
  responses: {
    200: {
      description: 'Foto menu berhasil diunggah',
      content: { 'application/json': { schema: SingleMenuResponseSchema } },
    },
    400: jsonErrorResponse('File foto tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Menu tidak ditemukan'),
  },
});

app.openapi(adminUploadMenuPhotoRoute, async (c) => {
  const user = c.get('user');
  const { id } = c.req.valid('param');
  const existing = await db.singleMenu.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Menu tidak ditemukan' } }, 404);
  }

  const formData = await c.req.formData().catch(() => null);
  const photoEntry = formData?.get('photo');
  if (!(photoEntry instanceof File)) {
    return c.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Field photo wajib berupa file gambar' } },
      400,
    );
  }

  const validated = await validateMenuPhotoFile(photoEntry);
  if (!validated.ok) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: validated.message } }, 400);
  }

  const fileName = await saveMenuPhoto(validated.type, validated.bytes);
  const updated = await db.singleMenu.update({
    where: { id },
    data: { imagePath: fileName },
  });
  await deleteMenuPhoto(existing.imagePath);

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'UPLOAD_SINGLE_MENU_PHOTO',
      entityType: 'SingleMenu',
      entityId: id,
      newValues: { imagePath: fileName },
    },
  });

  return c.json(serializeSingleMenu(updated), 200);
});

export default app;
