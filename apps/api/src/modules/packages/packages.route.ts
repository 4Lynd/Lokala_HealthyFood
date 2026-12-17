import { createRoute, z } from '@hono/zod-openapi';
import {
  dateToDayOfWeek,
  jakartaTodayDateString,
  MealSlotSchema,
  PackageResponseSchema,
  PublicMenuTodayResponseSchema,
  WeeklyPackageCreateSchema,
  WeeklyPackageUpdateSchema,
} from '@lokala/shared';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';
import { db } from '../../lib/db';
import {
  deleteMenuPhoto,
  saveMenuPhoto,
  validateMenuPhotoFile,
} from '../../lib/menu-photo-storage';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';

export const PackageItemResponseSchema = z.object({
  id: z.string(),
  packageDayId: z.string(),
  menuItemName: z.string(),
  itemPrice: z.number().int(),
  createdAt: z.string(),
});

export const PackageDayWithItemsResponseSchema = z.object({
  id: z.string(),
  weeklyPackageId: z.string(),
  dayOfWeek: z.number().int(),
  mealSlot: MealSlotSchema,
  price: z.number().int(),
  menuName: z.string(),
  description: z.string().nullable(),
  imagePath: z.string().nullable(),
  dailyQuota: z.number().int().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  packageItems: z.array(PackageItemResponseSchema),
});

export const PackageDetailResponseSchema = PackageResponseSchema.extend({
  packageDays: z.array(PackageDayWithItemsResponseSchema),
});

export const PackageMessageResponseSchema = z.object({
  message: z.string(),
});

export const PackageDayCreateBodySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(6),
  mealSlot: z.enum(['LUNCH', 'DINNER']).default('LUNCH'),
  price: z
    .number()
    .int({ message: 'Harga sesi harus bilangan bulat' })
    .nonnegative({ message: 'Harga sesi tidak boleh negatif' })
    .optional()
    .default(0),
  menuName: z.string().min(1, { message: 'Nama menu harian wajib diisi' }),
  description: z.string().optional().nullable(),
  dailyQuota: z.number().int().positive().optional().nullable(),
  packageItems: z
    .array(
      z.object({
        menuItemName: z.string().min(1, { message: 'Nama item menu wajib diisi' }),
        itemPrice: z.number().int().nonnegative().optional().default(0),
      }),
    )
    .min(1, { message: 'Minimal satu item menu per hari' }),
});

export const PackageDayUpdateBodySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(6).optional(),
  mealSlot: z.enum(['LUNCH', 'DINNER']).optional(),
  price: z
    .number()
    .int({ message: 'Harga sesi harus bilangan bulat' })
    .nonnegative({ message: 'Harga sesi tidak boleh negatif' })
    .optional(),
  menuName: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  dailyQuota: z.number().int().positive().optional().nullable(),
  packageItems: z
    .array(
      z.object({
        menuItemName: z.string().min(1, { message: 'Nama item menu wajib diisi' }),
        itemPrice: z.number().int().nonnegative().optional().default(0),
      }),
    )
    .min(1, { message: 'Minimal satu item menu per hari' })
    .optional(),
});

const PackageIdParamSchema = z.object({
  id: z.string().min(1),
});

const PackageDayIdParamSchema = z.object({
  id: z.string().min(1),
  dayId: z.string().min(1),
});

function serializePackageItem(item: {
  id: string;
  packageDayId: string;
  menuItemName: string;
  itemPrice: number;
  createdAt: Date;
}) {
  return {
    id: item.id,
    packageDayId: item.packageDayId,
    menuItemName: item.menuItemName,
    itemPrice: item.itemPrice,
    createdAt: item.createdAt.toISOString(),
  };
}

function serializePackageDay(day: {
  id: string;
  weeklyPackageId: string;
  dayOfWeek: number;
  mealSlot: 'LUNCH' | 'DINNER';
  price: number;
  menuName: string;
  description: string | null;
  imagePath: string | null;
  dailyQuota: number | null;
  createdAt: Date;
  updatedAt: Date;
  packageItems: Array<{
    id: string;
    packageDayId: string;
    menuItemName: string;
    itemPrice: number;
    createdAt: Date;
  }>;
}) {
  return {
    id: day.id,
    weeklyPackageId: day.weeklyPackageId,
    dayOfWeek: day.dayOfWeek,
    mealSlot: day.mealSlot,
    price: day.price,
    menuName: day.menuName,
    description: day.description,
    imagePath: day.imagePath,
    dailyQuota: day.dailyQuota,
    createdAt: day.createdAt.toISOString(),
    updatedAt: day.updatedAt.toISOString(),
    packageItems: day.packageItems.map(serializePackageItem),
  };
}

function serializePackage(pkg: {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imagePath: string | null;
  isPublished: boolean;
  weekStart: Date;
  weekEnd: Date;
  deliveryDays: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: pkg.id,
    name: pkg.name,
    description: pkg.description,
    price: pkg.price,
    imagePath: pkg.imagePath,
    isPublished: pkg.isPublished,
    weekStart: pkg.weekStart.toISOString(),
    weekEnd: pkg.weekEnd.toISOString(),
    deliveryDays: pkg.deliveryDays,
    createdAt: pkg.createdAt.toISOString(),
    updatedAt: pkg.updatedAt.toISOString(),
  };
}

function serializePackageWithDays(pkg: {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imagePath: string | null;
  isPublished: boolean;
  weekStart: Date;
  weekEnd: Date;
  deliveryDays: number;
  createdAt: Date;
  updatedAt: Date;
  packageDays: Array<Parameters<typeof serializePackageDay>[0]>;
}) {
  return {
    ...serializePackage(pkg),
    packageDays: pkg.packageDays.map(serializePackageDay),
  };
}

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

async function auditLog({
  userId,
  action,
  entityType,
  entityId,
  oldValues,
  newValues,
}: {
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: unknown;
  newValues?: unknown;
}) {
  const data: Record<string, unknown> = {
    userId,
    action,
    entityType,
    entityId,
  };
  if (oldValues !== undefined) {
    data.oldValues = oldValues;
  }
  if (newValues !== undefined) {
    data.newValues = newValues;
  }
  await db.auditLog.create({
    data: data as Parameters<typeof db.auditLog.create>[0]['data'],
  });
}

const adminListPackagesRoute = createRoute({
  method: 'get',
  path: '/admin/packages',
  tags: ['Packages'],
  summary: 'Daftar semua paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  responses: {
    200: {
      description: 'Daftar semua paket mingguan termasuk yang belum dipublikasikan',
      content: {
        'application/json': {
          schema: z.array(PackageDetailResponseSchema),
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- GET /api/v1/admin/packages (ADMIN: list semua package termasuk unpublished) ----
app.openapi(adminListPackagesRoute, async (c) => {
  const packages = await db.weeklyPackage.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      packageDays: {
        orderBy: { dayOfWeek: 'asc' },
        include: { packageItems: true },
      },
    },
  });
  return c.json(packages.map(serializePackageWithDays), 200);
});

const adminGetPackageRoute = createRoute({
  method: 'get',
  path: '/admin/packages/{id}',
  tags: ['Packages'],
  summary: 'Detail satu paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
  },
  responses: {
    200: {
      description: 'Detail paket mingguan',
      content: {
        'application/json': {
          schema: PackageDetailResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- GET /api/v1/admin/packages/:id (ADMIN: detail satu package) ----
app.openapi(adminGetPackageRoute, async (c) => {
  const { id } = c.req.valid('param');
  const pkg = await db.weeklyPackage.findUnique({
    where: { id },
    include: {
      packageDays: {
        orderBy: { dayOfWeek: 'asc' },
        include: { packageItems: true },
      },
    },
  });
  if (!pkg) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }
  return c.json(serializePackageWithDays(pkg), 200);
});

const adminCreatePackageRoute = createRoute({
  method: 'post',
  path: '/admin/packages',
  tags: ['Packages'],
  summary: 'Buat paket mingguan baru (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: WeeklyPackageCreateSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Paket mingguan berhasil dibuat',
      content: {
        'application/json': {
          schema: PackageDetailResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
  },
});

// ---- POST /api/v1/admin/packages (ADMIN: buat package + days + items) ----
app.openapi(adminCreatePackageRoute, async (c) => {
  const input = c.req.valid('json');
  const { id } = c.get('user');

  const pkg = await db.weeklyPackage.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      isPublished: input.isPublished ?? false,
      weekStart: new Date(input.weekStart),
      weekEnd: new Date(input.weekEnd),
      deliveryDays: input.deliveryDays ?? 7,
      packageDays: {
        create: input.packageDays.map((day) => ({
          dayOfWeek: day.dayOfWeek,
          mealSlot: day.mealSlot,
          price: day.price,
          menuName: day.menuName,
          description: day.description ?? null,
          dailyQuota: day.dailyQuota ?? null,
          packageItems: {
            create: day.packageItems.map((item) => ({
              menuItemName: item.menuItemName,
              itemPrice: item.itemPrice,
            })),
          },
        })),
      },
    },
    include: {
      packageDays: {
        orderBy: { dayOfWeek: 'asc' },
        include: { packageItems: true },
      },
    },
  });

  await auditLog({
    userId: id,
    action: 'CREATE',
    entityType: 'WeeklyPackage',
    entityId: pkg.id,
    newValues: {
      name: pkg.name,
      price: pkg.price,
      isPublished: pkg.isPublished,
    },
  });

  return c.json(serializePackageWithDays(pkg), 201);
});

const adminUpdatePackageRoute = createRoute({
  method: 'patch',
  path: '/admin/packages/{id}',
  tags: ['Packages'],
  summary: 'Perbarui paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: WeeklyPackageUpdateSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Paket mingguan berhasil diperbarui',
      content: {
        'application/json': {
          schema: PackageDetailResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- PATCH /api/v1/admin/packages/:id (ADMIN: update package) ----
app.openapi(adminUpdatePackageRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const { id: userId } = c.get('user');

  const existing = await db.weeklyPackage.findUnique({ where: { id } });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }

  const updateData: Record<string, unknown> = {};
  if (input.name !== undefined) updateData.name = input.name;
  if (input.description !== undefined) updateData.description = input.description ?? null;
  if (input.price !== undefined) updateData.price = input.price;
  if (input.isPublished !== undefined) updateData.isPublished = input.isPublished;
  if (input.weekStart !== undefined) updateData.weekStart = new Date(input.weekStart);
  if (input.weekEnd !== undefined) updateData.weekEnd = new Date(input.weekEnd);
  if (input.deliveryDays !== undefined) updateData.deliveryDays = input.deliveryDays;

  const pkg = await db.weeklyPackage.update({
    where: { id },
    data: updateData,
    include: {
      packageDays: {
        orderBy: { dayOfWeek: 'asc' },
        include: { packageItems: true },
      },
    },
  });

  await auditLog({
    userId,
    action: 'UPDATE',
    entityType: 'WeeklyPackage',
    entityId: pkg.id,
    oldValues: { name: existing.name, price: existing.price, isPublished: existing.isPublished },
    newValues: { name: pkg.name, price: pkg.price, isPublished: pkg.isPublished },
  });

  return c.json(serializePackageWithDays(pkg), 200);
});

const adminDeletePackageRoute = createRoute({
  method: 'delete',
  path: '/admin/packages/{id}',
  tags: ['Packages'],
  summary: 'Hapus paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
  },
  responses: {
    200: {
      description: 'Paket berhasil dihapus',
      content: {
        'application/json': {
          schema: PackageMessageResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- DELETE /api/v1/admin/packages/:id (ADMIN: hapus package) ----
app.openapi(adminDeletePackageRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const existing = await db.weeklyPackage.findUnique({
    where: { id },
    include: { packageDays: { include: { packageItems: true } } },
  });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }

  await db.weeklyPackage.delete({ where: { id } });

  await auditLog({
    userId,
    action: 'DELETE',
    entityType: 'WeeklyPackage',
    entityId: id,
    oldValues: {
      name: existing.name,
      price: existing.price,
      isPublished: existing.isPublished,
      packageDays: existing.packageDays,
    },
  });

  return c.json({ message: 'Paket berhasil dihapus' }, 200);
});

const adminPublishPackageRoute = createRoute({
  method: 'patch',
  path: '/admin/packages/{id}/publish',
  tags: ['Packages'],
  summary: 'Publikasikan paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
  },
  responses: {
    200: {
      description: 'Paket berhasil dipublikasikan',
      content: {
        'application/json': {
          schema: PackageResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- PATCH /api/v1/admin/packages/:id/publish (ADMIN: publish) ----
app.openapi(adminPublishPackageRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const existing = await db.weeklyPackage.findUnique({ where: { id } });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }

  const pkg = await db.weeklyPackage.update({
    where: { id },
    data: { isPublished: true },
  });

  await auditLog({
    userId,
    action: 'PUBLISH',
    entityType: 'WeeklyPackage',
    entityId: pkg.id,
    oldValues: { isPublished: existing.isPublished },
    newValues: { isPublished: pkg.isPublished },
  });

  return c.json(serializePackage(pkg), 200);
});

const adminUnpublishPackageRoute = createRoute({
  method: 'patch',
  path: '/admin/packages/{id}/unpublish',
  tags: ['Packages'],
  summary: 'Batalkan publikasi paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
  },
  responses: {
    200: {
      description: 'Publikasi paket berhasil dibatalkan',
      content: {
        'application/json': {
          schema: PackageResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- PATCH /api/v1/admin/packages/:id/unpublish (ADMIN: unpublish) ----
app.openapi(adminUnpublishPackageRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const existing = await db.weeklyPackage.findUnique({ where: { id } });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }

  const pkg = await db.weeklyPackage.update({
    where: { id },
    data: { isPublished: false },
  });

  await auditLog({
    userId,
    action: 'UNPUBLISH',
    entityType: 'WeeklyPackage',
    entityId: pkg.id,
    oldValues: { isPublished: existing.isPublished },
    newValues: { isPublished: pkg.isPublished },
  });

  return c.json(serializePackage(pkg), 200);
});

const adminCreatePackageDayRoute = createRoute({
  method: 'post',
  path: '/admin/packages/{id}/days',
  tags: ['Packages'],
  summary: 'Tambah hari/sesi ke paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PackageDayCreateBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'PackageDay berhasil dibuat',
      content: {
        'application/json': {
          schema: PackageDayWithItemsResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

// ---- POST /api/v1/admin/packages/:id/days (ADMIN: tambah PackageDay) ----
app.openapi(adminCreatePackageDayRoute, async (c) => {
  const { id: packageId } = c.req.valid('param');
  const input = c.req.valid('json');
  const { id: userId } = c.get('user');

  const existing = await db.weeklyPackage.findUnique({ where: { id: packageId } });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } },
      404,
    );
  }

  const pkgDay = await db.packageDay.create({
    data: {
      weeklyPackageId: packageId,
      dayOfWeek: input.dayOfWeek,
      mealSlot: input.mealSlot,
      price: input.price,
      menuName: input.menuName,
      description: input.description ?? null,
      dailyQuota: input.dailyQuota ?? null,
      packageItems: {
        create: input.packageItems.map((item) => ({
          menuItemName: item.menuItemName,
          itemPrice: item.itemPrice,
        })),
      },
    },
    include: { packageItems: true },
  });

  await auditLog({
    userId,
    action: 'CREATE',
    entityType: 'PackageDay',
    entityId: pkgDay.id,
    newValues: {
      dayOfWeek: pkgDay.dayOfWeek,
      mealSlot: pkgDay.mealSlot,
      price: pkgDay.price,
      menuName: pkgDay.menuName,
    },
  });

  return c.json(serializePackageDay(pkgDay), 201);
});

const adminUpdatePackageDayRoute = createRoute({
  method: 'patch',
  path: '/admin/packages/{id}/days/{dayId}',
  tags: ['Packages'],
  summary: 'Perbarui hari/sesi paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageDayIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PackageDayUpdateBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'PackageDay berhasil diperbarui',
      content: {
        'application/json': {
          schema: PackageDayWithItemsResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('PackageDay tidak ditemukan'),
  },
});

// ---- PATCH /api/v1/admin/packages/:id/days/:dayId (ADMIN: update PackageDay) ----
app.openapi(adminUpdatePackageDayRoute, async (c) => {
  const { id: packageId, dayId } = c.req.valid('param');
  const input = c.req.valid('json');
  const { id: userId } = c.get('user');

  const existing = await db.packageDay.findFirst({
    where: { id: dayId, weeklyPackageId: packageId },
  });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'PackageDay tidak ditemukan' } },
      404,
    );
  }

  const updateData: Record<string, unknown> = {};
  if (input.dayOfWeek !== undefined) updateData.dayOfWeek = input.dayOfWeek;
  if (input.mealSlot !== undefined) updateData.mealSlot = input.mealSlot;
  if (input.price !== undefined) updateData.price = input.price;
  if (input.menuName !== undefined) updateData.menuName = input.menuName;
  if (input.description !== undefined)
    updateData.description = input.description ?? null;
  if (input.dailyQuota !== undefined)
    updateData.dailyQuota = input.dailyQuota ?? null;

  const pkgDay = await db.$transaction(async (tx) => {
    if (input.packageItems !== undefined) {
      await tx.packageItem.deleteMany({ where: { packageDayId: dayId } });
      await tx.packageItem.createMany({
        data: input.packageItems.map((item) => ({
          packageDayId: dayId,
          menuItemName: item.menuItemName,
          itemPrice: item.itemPrice,
        })),
      });
    }
    return tx.packageDay.update({
      where: { id: dayId },
      data: updateData,
      include: { packageItems: true },
    });
  });

  await auditLog({
    userId,
    action: 'UPDATE',
    entityType: 'PackageDay',
    entityId: pkgDay.id,
    oldValues: {
      dayOfWeek: existing.dayOfWeek,
      mealSlot: existing.mealSlot,
      price: existing.price,
      menuName: existing.menuName,
    },
    newValues: {
      dayOfWeek: pkgDay.dayOfWeek,
      mealSlot: pkgDay.mealSlot,
      price: pkgDay.price,
      menuName: pkgDay.menuName,
    },
  });

  return c.json(serializePackageDay(pkgDay), 200);
});

const adminDeletePackageDayRoute = createRoute({
  method: 'delete',
  path: '/admin/packages/{id}/days/{dayId}',
  tags: ['Packages'],
  summary: 'Hapus hari/sesi paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: PackageDayIdParamSchema,
  },
  responses: {
    200: {
      description: 'PackageDay berhasil dihapus',
      content: {
        'application/json': {
          schema: PackageMessageResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('PackageDay tidak ditemukan'),
  },
});

// ---- DELETE /api/v1/admin/packages/:id/days/:dayId (ADMIN: hapus PackageDay) ----
app.openapi(adminDeletePackageDayRoute, async (c) => {
  const { id: packageId, dayId } = c.req.valid('param');
  const { id: userId } = c.get('user');

  const existing = await db.packageDay.findFirst({
    where: { id: dayId, weeklyPackageId: packageId },
    include: { packageItems: true },
  });
  if (!existing) {
    return c.json(
      { error: { code: 'NOT_FOUND', message: 'PackageDay tidak ditemukan' } },
      404,
    );
  }

  await db.packageDay.delete({ where: { id: dayId } });

  await auditLog({
    userId,
    action: 'DELETE',
    entityType: 'PackageDay',
    entityId: dayId,
    oldValues: {
      dayOfWeek: existing.dayOfWeek,
      mealSlot: existing.mealSlot,
      price: existing.price,
      menuName: existing.menuName,
      packageItems: existing.packageItems,
    },
  });

  return c.json({ message: 'PackageDay berhasil dihapus' }, 200);
});

const listPublicMenuTodayRoute = createRoute({
  method: 'get',
  path: '/public/menu-today',
  tags: ['Packages'],
  summary: 'Menu hari ini dan jadwal mingguan dari paket terpublikasi (Publik)',
  responses: {
    200: {
      description: 'Detail menu sesi siang/malam hari ini dan jadwal Senin-Sabtu',
      content: {
        'application/json': {
          schema: PublicMenuTodayResponseSchema,
        },
      },
    },
  },
});

function serializePublicMenuDish(
  day: {
    menuName: string;
    description: string | null;
    imagePath: string | null;
    price: number;
    packageItems: Array<{ menuItemName: string; itemPrice: number }>;
  },
  fallbackImagePath: string | null,
) {
  const itemsTotal = day.packageItems.reduce((sum, item) => sum + item.itemPrice, 0);
  return {
    menuName: day.menuName,
    description: day.description,
    imagePath: day.imagePath ?? fallbackImagePath,
    pricePerBox: day.price + itemsTotal,
    items: day.packageItems.map((item) => item.menuItemName),
  };
}

// ---- GET /api/v1/public/menu-today (Publik untuk landing page) ----
app.openapi(listPublicMenuTodayRoute, async (c) => {
  const now = new Date();
  const todayStr = jakartaTodayDateString(now);
  const rawDow = dateToDayOfWeek(todayStr);
  const todayDayOfWeek = rawDow >= 1 && rawDow <= 6 ? rawDow : 1;

  const packageInclude = {
    packageDays: {
      orderBy: { dayOfWeek: 'asc' as const },
      include: { packageItems: true },
    },
  };

  const activePackage = await db.weeklyPackage.findFirst({
    where: {
      isPublished: true,
      weekStart: { lte: now },
      weekEnd: { gte: now },
    },
    orderBy: { createdAt: 'desc' },
    include: packageInclude,
  });

  const pkg =
    activePackage ??
    (await db.weeklyPackage.findFirst({
      where: { isPublished: true },
      orderBy: [{ weekStart: 'desc' }, { createdAt: 'desc' }],
      include: packageInclude,
    }));

  if (!pkg) {
    return c.json(
      {
        packageId: null,
        packageName: null,
        todayDayOfWeek,
        lunch: null,
        dinner: null,
        weeklyDays: [],
      },
      200,
    );
  }

  const lunchDay = pkg.packageDays.find(
    (d) => d.dayOfWeek === todayDayOfWeek && d.mealSlot === 'LUNCH',
  );
  const dinnerDay = pkg.packageDays.find(
    (d) => d.dayOfWeek === todayDayOfWeek && d.mealSlot === 'DINNER',
  );

  const lunchFallbackImage =
    pkg.packageDays.find((d) => d.mealSlot === 'LUNCH' && d.imagePath !== null)?.imagePath ?? null;
  const dinnerFallbackImage =
    pkg.packageDays.find((d) => d.mealSlot === 'DINNER' && d.imagePath !== null)?.imagePath ??
    null;

  const weeklyDays = [1, 2, 3, 4, 5, 6].map((dayOfWeek) => {
    const lunch = pkg.packageDays.find(
      (d) => d.dayOfWeek === dayOfWeek && d.mealSlot === 'LUNCH',
    );
    const dinner = pkg.packageDays.find(
      (d) => d.dayOfWeek === dayOfWeek && d.mealSlot === 'DINNER',
    );
    return {
      dayOfWeek,
      lunchMenu: lunch?.menuName ?? null,
      dinnerMenu: dinner?.menuName ?? null,
    };
  });

  return c.json(
    {
      packageId: pkg.id,
      packageName: pkg.name,
      todayDayOfWeek,
      lunch: lunchDay ? serializePublicMenuDish(lunchDay, lunchFallbackImage) : null,
      dinner: dinnerDay ? serializePublicMenuDish(dinnerDay, dinnerFallbackImage) : null,
      weeklyDays,
    },
    200,
  );
});

const listPublishedPackagesRoute = createRoute({
  method: 'get',
  path: '/packages',
  tags: ['Packages'],
  summary: 'Daftar paket mingguan terpublikasi (User)',
  security: bearerSecurity,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: 'Daftar paket mingguan yang sudah dipublikasikan',
      content: {
        'application/json': {
          schema: z.array(PackageDetailResponseSchema),
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
  },
});

// ---- GET /api/v1/packages (USER: hanya published) ----
app.openapi(listPublishedPackagesRoute, async (c) => {
  const packages = await db.weeklyPackage.findMany({
    where: { isPublished: true },
    orderBy: { createdAt: 'desc' },
    include: {
      packageDays: {
        orderBy: { dayOfWeek: 'asc' },
        include: { packageItems: true },
      },
    },
  });
  return c.json(packages.map(serializePackageWithDays), 200);
});

// ---- POST /api/v1/admin/packages/:id/photo (ADMIN) ----
const uploadPackagePhotoRoute = createRoute({
  method: 'post',
  path: '/admin/packages/{id}/photo',
  tags: ['Admin Packages'],
  summary: 'Unggah foto paket mingguan (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: { params: PackageIdParamSchema },
  responses: {
    200: {
      description: 'Foto paket berhasil diunggah',
      content: { 'application/json': { schema: PackageResponseSchema } },
    },
    400: jsonErrorResponse('File foto tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Paket tidak ditemukan'),
  },
});

app.openapi(uploadPackagePhotoRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const existing = await db.weeklyPackage.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Paket tidak ditemukan' } }, 404);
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
  const updated = await db.weeklyPackage.update({
    where: { id },
    data: { imagePath: fileName },
  });
  await deleteMenuPhoto(existing.imagePath);

  await auditLog({
    userId,
    action: 'UPLOAD_PHOTO',
    entityType: 'WeeklyPackage',
    entityId: id,
    newValues: { imagePath: fileName },
  });

  return c.json(serializePackage(updated), 200);
});

// ---- POST /api/v1/admin/packages/:id/days/:dayId/photo (ADMIN) ----
const uploadPackageDayPhotoRoute = createRoute({
  method: 'post',
  path: '/admin/packages/{id}/days/{dayId}/photo',
  tags: ['Admin Packages'],
  summary: 'Unggah foto makanan untuk sesi paket (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: { params: PackageDayIdParamSchema },
  responses: {
    200: {
      description: 'Foto sesi berhasil diunggah',
      content: { 'application/json': { schema: PackageDayWithItemsResponseSchema } },
    },
    400: jsonErrorResponse('File foto tidak valid'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Sesi paket tidak ditemukan'),
  },
});

app.openapi(uploadPackageDayPhotoRoute, async (c) => {
  const { id: packageId, dayId } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const existing = await db.packageDay.findFirst({
    where: { id: dayId, weeklyPackageId: packageId },
  });
  if (!existing) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'PackageDay tidak ditemukan' } }, 404);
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
  const updated = await db.packageDay.update({
    where: { id: dayId },
    data: { imagePath: fileName },
    include: { packageItems: true },
  });
  await deleteMenuPhoto(existing.imagePath);

  await auditLog({
    userId,
    action: 'UPLOAD_PHOTO',
    entityType: 'PackageDay',
    entityId: dayId,
    newValues: { imagePath: fileName },
  });

  return c.json(serializePackageDay(updated), 200);
});

export default app;
export { app };