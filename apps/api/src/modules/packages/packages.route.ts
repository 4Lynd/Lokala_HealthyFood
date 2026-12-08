import { Hono } from 'hono';
import { z } from 'zod';
import {
  WeeklyPackageCreateSchema,
  WeeklyPackageUpdateSchema,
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

async function parseJson(c: { req: { json: () => unknown } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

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

app.onError((err, c) => {
  return c.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
    500,
  );
});

// ---- GET /api/v1/admin/packages (ADMIN: list semua package termasuk unpublished) ----
app.get(
  '/admin/packages',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const packages = await db.weeklyPackage.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        packageDays: {
          orderBy: { dayOfWeek: 'asc' },
          include: { packageItems: true },
        },
      },
    });
    return c.json(packages, 200);
  },
);

// ---- GET /api/v1/admin/packages/:id (ADMIN: detail satu package) ----
app.get(
  '/admin/packages/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id } = c.req.param();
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
    return c.json(pkg, 200);
  },
);

// ---- POST /api/v1/admin/packages (ADMIN: buat package + days + items) ----
app.post(
  '/admin/packages',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const validation = validateBody(
      WeeklyPackageCreateSchema,
      await parseJson(c),
    );
    if (!validation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.message } },
        400,
      );
    }
    const input = validation.data;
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

    return c.json(pkg, 201);
  },
);

// ---- PATCH /api/v1/admin/packages/:id (ADMIN: update package) ----
app.patch(
  '/admin/packages/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id } = c.req.param();
    const validation = validateBody(
      WeeklyPackageUpdateSchema,
      await parseJson(c),
    );
    if (!validation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.message } },
        400,
      );
    }
    const input = validation.data;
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

    return c.json(pkg, 200);
  },
);

// ---- DELETE /api/v1/admin/packages/:id (ADMIN: hapus package) ----
app.delete(
  '/admin/packages/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id } = c.req.param();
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
  },
);

// ---- PATCH /api/v1/admin/packages/:id/publish (ADMIN: publish) ----
app.patch(
  '/admin/packages/:id/publish',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id } = c.req.param();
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

    return c.json(pkg, 200);
  },
);

// ---- PATCH /api/v1/admin/packages/:id/unpublish (ADMIN: unpublish) ----
app.patch(
  '/admin/packages/:id/unpublish',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id } = c.req.param();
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

    return c.json(pkg, 200);
  },
);

// ---- POST /api/v1/admin/packages/:id/days (ADMIN: tambah PackageDay) ----
app.post(
  '/admin/packages/:id/days',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id: packageId } = c.req.param();
    const { id: userId } = c.get('user');

    const daySchema = z.object({
      dayOfWeek: z.number().int().min(1).max(6),
      mealSlot: z.enum(['LUNCH', 'DINNER']).default('LUNCH'),
      price: z.number().int().positive({ message: 'Harga sesi harus lebih dari 0' }),
      menuName: z.string().min(1, { message: 'Nama menu harian wajib diisi' }),
      description: z.string().optional().nullable(),
      dailyQuota: z.number().int().positive().optional().nullable(),
      packageItems: z.array(
        z.object({
          menuItemName: z.string().min(1, { message: 'Nama item menu wajib diisi' }),
          itemPrice: z.number().int().positive(),
        }),
      ).min(1, { message: 'Minimal satu item menu per hari' }),
    });

    const validation = validateBody(daySchema, await parseJson(c));
    if (!validation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.message } },
        400,
      );
    }
    const input = validation.data;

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

    return c.json(pkgDay, 201);
  },
);

// ---- PATCH /api/v1/admin/packages/:id/days/:dayId (ADMIN: update PackageDay) ----
app.patch(
  '/admin/packages/:id/days/:dayId',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id: packageId, dayId } = c.req.param();
    const { id: userId } = c.get('user');

    const daySchema = z.object({
      dayOfWeek: z.number().int().min(1).max(6).optional(),
      mealSlot: z.enum(['LUNCH', 'DINNER']).optional(),
      price: z.number().int().positive({ message: 'Harga sesi harus lebih dari 0' }).optional(),
      menuName: z.string().min(1).optional(),
      description: z.string().optional().nullable(),
      dailyQuota: z.number().int().positive().optional().nullable(),
    });

    const validation = validateBody(daySchema, await parseJson(c));
    if (!validation.ok) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: validation.message } },
        400,
      );
    }
    const input = validation.data;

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

    const pkgDay = await db.packageDay.update({
      where: { id: dayId },
      data: updateData,
      include: { packageItems: true },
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

    return c.json(pkgDay, 200);
  },
);

// ---- DELETE /api/v1/admin/packages/:id/days/:dayId (ADMIN: hapus PackageDay) ----
app.delete(
  '/admin/packages/:id/days/:dayId',
  requireAuth,
  requireRole('ADMIN'),
  async (c) => {
    const { id: packageId, dayId } = c.req.param();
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
  },
);

// ---- GET /api/v1/packages (USER: hanya published) ----
app.get(
  '/packages',
  requireAuth,
  async (c) => {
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
    return c.json(packages, 200);
  },
);

export default app;
export { app };