import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { haversineKm } from '@lokala/routing';
import {
  DELIVERY_FEE_PER_KM_KEY,
  DELIVERY_SETTING_DEFAULTS,
  DEPOT_SETTING_KEY,
  FREE_DELIVERY_RADIUS_KM_KEY,
  MAX_DELIVERY_RADIUS_KM_KEY,
  OPERATIONAL_TIMEZONE,
  orderDayDateString,
  type AdminAuditLogItem,
  type AdminAuditLogsQuery,
  type AdminDeleteOrderResponse,
  type AdminOrderItem,
  type AdminOrdersQuery,
  type AdminOrderStatusGroup,
  type AdminOverviewResponse,
  type AdminUserCreateInput,
  type AdminUserItem,
  type AdminUsersQuery,
  type AdminUserUpdateInput,
} from '@lokala/shared';
import { hashPassword } from '../../lib/auth';
import { db } from '../../lib/db';
import { PAYMENT_PROOF_DIR } from '../../lib/payment-proof-storage';
import { maskAccountNumber, serializePaymentProofSummary } from '../../lib/payment-service';

const SURAKARTA_CENTER_LAT = -7.5666;
const SURAKARTA_CENTER_LNG = 110.8282;
const SURAKARTA_METRO_RADIUS_KM = 35;

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

const jakartaYmdFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: OPERATIONAL_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function currentJakartaDateString(now: Date = new Date()): string {
  const parts = jakartaYmdFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

interface ParsedDepotInfo {
  configured: boolean;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  inSurakarta: boolean;
}

function parseDepotSetting(raw: unknown): ParsedDepotInfo {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      configured: false,
      name: null,
      address: null,
      latitude: null,
      longitude: null,
      inSurakarta: false,
    };
  }
  const rawName = 'name' in raw && typeof raw.name === 'string' ? raw.name.trim() : null;
  const rawAddress =
    'address' in raw && typeof raw.address === 'string' ? raw.address.trim() : null;
  const rawLat = 'latitude' in raw ? raw.latitude : undefined;
  const rawLng = 'longitude' in raw ? raw.longitude : undefined;

  const hasValidCoords =
    typeof rawLat === 'number' &&
    typeof rawLng === 'number' &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180;

  if (!hasValidCoords) {
    return {
      configured: false,
      name: rawName || null,
      address: rawAddress || null,
      latitude: null,
      longitude: null,
      inSurakarta: false,
    };
  }

  const distFromSolo = haversineKm(
    SURAKARTA_CENTER_LAT,
    SURAKARTA_CENTER_LNG,
    rawLat,
    rawLng,
  );
  const inSurakarta =
    Number.isFinite(distFromSolo) && distFromSolo <= SURAKARTA_METRO_RADIUS_KM;

  return {
    configured: true,
    name: rawName || null,
    address: rawAddress || null,
    latitude: rawLat,
    longitude: rawLng,
    inSurakarta,
  };
}

function readNonNegativeInt(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
    return raw;
  }
  return fallback;
}

export async function getAdminOverview(dateParam?: string): Promise<AdminOverviewResponse> {
  const targetDate = dateParam ?? currentJakartaDateString();

  const [
    orders,
    refunds,
    paidOrderDays,
    publishedPackagesCount,
    activeCouriersCount,
    settingsRows,
  ] = await Promise.all([
    db.order.findMany({
      select: {
        status: true,
        totalAmount: true,
        deliveryFee: true,
      },
    }),
    db.refund.findMany({
      select: {
        status: true,
        amount: true,
      },
    }),
    db.orderDay.findMany({
      where: {
        status: { notIn: ['CANCELLED', 'CANCEL_PENDING'] },
        order: { status: 'PAID' },
      },
      select: {
        dayOfWeek: true,
        mealSlot: true,
        quantity: true,
        order: { select: { weekStart: true } },
      },
    }),
    db.weeklyPackage.count({ where: { isPublished: true } }),
    db.user.count({ where: { role: 'COURIER', isActive: true } }),
    db.setting.findMany({
      where: {
        key: {
          in: [
            DEPOT_SETTING_KEY,
            FREE_DELIVERY_RADIUS_KM_KEY,
            DELIVERY_FEE_PER_KM_KEY,
            MAX_DELIVERY_RADIUS_KM_KEY,
          ],
        },
      },
    }),
  ]);

  let paid = 0;
  let pendingPayment = 0;
  let expired = 0;
  let cancelled = 0;
  let draft = 0;
  let grossPaidRevenue = 0;
  let totalDeliveryFeePaid = 0;

  for (const order of orders) {
    if (order.status === 'PAID') {
      paid += 1;
      grossPaidRevenue += order.totalAmount;
      totalDeliveryFeePaid += order.deliveryFee;
    } else if (order.status === 'PENDING_PAYMENT') {
      pendingPayment += 1;
    } else if (order.status === 'EXPIRED') {
      expired += 1;
    } else if (order.status === 'CANCELLED') {
      cancelled += 1;
    } else if (order.status === 'DRAFT') {
      draft += 1;
    }
  }

  let totalRefundedAmount = 0;
  let pendingRefundRequests = 0;
  let approvedRefundsAwaitingProcess = 0;

  for (const refund of refunds) {
    if (refund.status === 'REQUESTED') {
      pendingRefundRequests += 1;
    } else if (refund.status === 'APPROVED') {
      approvedRefundsAwaitingProcess += 1;
      totalRefundedAmount += refund.amount;
    } else if (refund.status === 'PROCESSING' || refund.status === 'REFUNDED') {
      totalRefundedAmount += refund.amount;
    }
  }

  let lunchStops = 0;
  let lunchBoxes = 0;
  let dinnerStops = 0;
  let dinnerBoxes = 0;

  for (const od of paidOrderDays) {
    const dayDate = orderDayDateString(od.order.weekStart, od.dayOfWeek);
    if (dayDate !== targetDate) continue;
    if (od.mealSlot === 'LUNCH') {
      lunchStops += 1;
      lunchBoxes += od.quantity;
    } else {
      dinnerStops += 1;
      dinnerBoxes += od.quantity;
    }
  }

  const settingMap: Record<string, unknown> = {};
  for (const row of settingsRows) {
    settingMap[row.key] = row.value;
  }

  const depotInfo = parseDepotSetting(settingMap[DEPOT_SETTING_KEY]);
  const freeDeliveryRadiusKm = readNonNegativeInt(
    settingMap[FREE_DELIVERY_RADIUS_KM_KEY],
    DELIVERY_SETTING_DEFAULTS.freeRadiusKm,
  );
  const deliveryFeePerKm = readNonNegativeInt(
    settingMap[DELIVERY_FEE_PER_KM_KEY],
    DELIVERY_SETTING_DEFAULTS.feePerKm,
  );
  const rawMax = settingMap[MAX_DELIVERY_RADIUS_KM_KEY];
  const maxDeliveryRadiusKm =
    typeof rawMax === 'number' && Number.isInteger(rawMax) && rawMax >= 0 ? rawMax : null;

  return {
    date: targetDate,
    ordersByStatus: {
      total: orders.length,
      paid,
      pendingPayment,
      expired,
      cancelled,
      draft,
    },
    financials: {
      grossPaidRevenue,
      totalDeliveryFeePaid,
      totalRefundedAmount,
      netRevenue: Math.max(0, grossPaidRevenue - totalRefundedAmount),
    },
    todayBoxes: {
      lunchStops,
      lunchBoxes,
      dinnerStops,
      dinnerBoxes,
      totalStops: lunchStops + dinnerStops,
      totalBoxes: lunchBoxes + dinnerBoxes,
    },
    pendingRefundRequests,
    approvedRefundsAwaitingProcess,
    publishedPackagesCount,
    activeCouriersCount,
    readiness: {
      depotConfigured: depotInfo.configured,
      depotName: depotInfo.name,
      depotAddress: depotInfo.address,
      depotInSurakarta: depotInfo.inSurakarta,
      freeDeliveryRadiusKm,
      deliveryFeePerKm,
      maxDeliveryRadiusKm,
      deliveryFeeNeedsAttention: deliveryFeePerKm === 0,
    },
  };
}

type FilterOrderStatus = NonNullable<AdminOrdersQuery['status']>;

const ORDER_STATUS_GROUP_MAP: Record<AdminOrderStatusGroup, FilterOrderStatus[]> = {
  NEW: ['PENDING_PAYMENT', 'DRAFT'],
  APPROVED: ['PAID'],
  CANCELLED: ['CANCELLED', 'EXPIRED'],
};

function resolveOrderStatusFilter(
  status?: FilterOrderStatus,
  statusGroup?: AdminOrderStatusGroup,
): { status?: FilterOrderStatus | { in: FilterOrderStatus[] } } {
  if (statusGroup) {
    const allowed = ORDER_STATUS_GROUP_MAP[statusGroup];
    if (status) {
      return allowed.includes(status) ? { status } : { status: { in: [] } };
    }
    return { status: { in: allowed } };
  }
  return status ? { status } : {};
}

export async function listAdminOrders(query: AdminOrdersQuery): Promise<AdminOrderItem[]> {
  const depotRow = await db.setting.findUnique({ where: { key: DEPOT_SETTING_KEY } });
  const depotInfo = parseDepotSetting(depotRow?.value);

  const orders = await db.order.findMany({
    where: {
      ...resolveOrderStatusFilter(query.status, query.statusGroup),
      ...(query.paymentStatus ? { payment: { status: query.paymentStatus } } : {}),
      ...(query.courierId
        ? {
            courierAssignments: {
              some: { courierId: query.courierId },
            },
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: {
          email: true,
          addresses: { where: { isDefault: true } },
        },
      },
      weeklyPackage: {
        select: { name: true },
      },
      payment: {
        include: {
          paymentProofs: {
            orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
          },
        },
      },
      invoice: true,
      orderDays: {
        orderBy: [{ dayOfWeek: 'asc' }, { mealSlot: 'asc' }],
        include: {
          singleMenu: { select: { name: true } },
          courierAssignment: {
            include: {
              courier: { select: { id: true, email: true } },
            },
          },
        },
      },
    },
  });

  const normalizedSearch = query.search ? query.search.trim().toLowerCase() : '';
  const result: AdminOrderItem[] = [];

  for (const order of orders) {
    if (query.weekStart) {
      const orderMondayWib = orderDayDateString(order.weekStart, 1);
      if (orderMondayWib !== query.weekStart) {
        continue;
      }
    }

    const resolvedPackageName =
      order.weeklyPackage?.name ??
      order.orderDays[0]?.singleMenu?.name ??
      'Menu Sekali Pesan';

    if (normalizedSearch) {
      const matchesId = order.id.toLowerCase().includes(normalizedSearch);
      const matchesEmail = order.user.email.toLowerCase().includes(normalizedSearch);
      const matchesPkg = resolvedPackageName.toLowerCase().includes(normalizedSearch);
      const matchesInv = order.invoice?.invoiceNo.toLowerCase().includes(normalizedSearch) ?? false;
      if (!matchesId && !matchesEmail && !matchesPkg && !matchesInv) {
        continue;
      }
    }

    const addr = order.user.addresses[0];
    let customerAddress: AdminOrderItem['customerAddress'] = null;
    if (addr) {
      let distanceKm: number | null = null;
      if (
        depotInfo.configured &&
        depotInfo.latitude !== null &&
        depotInfo.longitude !== null &&
        Number.isFinite(addr.latitude) &&
        Number.isFinite(addr.longitude)
      ) {
        const rawDist = haversineKm(
          depotInfo.latitude,
          depotInfo.longitude,
          addr.latitude,
          addr.longitude,
        );
        if (Number.isFinite(rawDist)) {
          distanceKm = Number(rawDist.toFixed(2));
        }
      }
      customerAddress = {
        label: addr.label,
        street: addr.street,
        city: addr.city,
        postalCode: addr.postalCode,
        note: addr.note ?? null,
        latitude: addr.latitude,
        longitude: addr.longitude,
        distanceKm,
      };
    }

    result.push({
      id: order.id,
      userId: order.userId,
      customerEmail: order.user.email,
      weeklyPackageId: order.weeklyPackageId,
      packageName: resolvedPackageName,
      status: order.status,
      totalAmount: order.totalAmount,
      deliveryFee: order.deliveryFee,
      weekStart: order.weekStart.toISOString(),
      weekEnd: order.weekEnd.toISOString(),
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      customerAddress,
      payment: order.payment
        ? (() => {
            const latestProofRow = order.payment.paymentProofs[0] ?? null;
            const latestProof = latestProofRow
              ? serializePaymentProofSummary(latestProofRow)
              : null;
            return {
              id: order.payment.id,
              method: order.payment.method,
              status: order.payment.status,
              amount: order.payment.amount,
              uniqueCode: order.payment.uniqueCode,
              payableAmount: order.payment.amount + (order.payment.uniqueCode ?? 0),
              providerRef: order.payment.providerRef,
              paidAt: order.payment.paidAt ? order.payment.paidAt.toISOString() : null,
              expiredAt: order.payment.expiredAt ? order.payment.expiredAt.toISOString() : null,
              hasProof: latestProof !== null,
              proofImageUrl: latestProof ? `/api/v1/orders/${order.id}/payment/proof` : null,
              latestProof,
            };
          })()
        : null,
      invoice: order.invoice
        ? {
            id: order.invoice.id,
            invoiceNo: order.invoice.invoiceNo,
            amount: order.invoice.amount,
            issuedAt: order.invoice.issuedAt.toISOString(),
          }
        : null,
      orderDays: order.orderDays.map((od) => ({
        id: od.id,
        dayOfWeek: od.dayOfWeek,
        date: orderDayDateString(order.weekStart, od.dayOfWeek),
        mealSlot: od.mealSlot,
        quantity: od.quantity,
        status: od.status,
        dayPrice: od.dayPrice,
        deliveryFee: od.deliveryFee,
        note: od.note,
        courierId: od.courierAssignment ? od.courierAssignment.courierId : null,
        courierEmail: od.courierAssignment ? od.courierAssignment.courier.email : null,
      })),
    });
  }

  return result;
}

function serializeAdminUser(user: {
  id: string;
  email: string;
  role: 'ADMIN' | 'CHEF' | 'COURIER' | 'USER';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): AdminUserItem {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function listAdminUsers(query: AdminUsersQuery): Promise<AdminUserItem[]> {
  const users = await db.user.findMany({
    where: {
      ...(query.role ? { role: query.role } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive === 'true' } : {}),
    },
    select: USER_PUBLIC_SELECT,
    orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
  });
  return users.map(serializeAdminUser);
}

export async function createAdminUser(args: {
  adminId: string;
  input: AdminUserCreateInput;
}): Promise<AdminUserItem> {
  const existing = await db.user.findUnique({
    where: { email: args.input.email },
    select: { id: true },
  });
  if (existing) {
    throw new Error('EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await hashPassword(args.input.password);

  try {
    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: args.input.email,
          passwordHash,
          role: args.input.role,
          isActive: true,
        },
        select: USER_PUBLIC_SELECT,
      });

      await tx.auditLog.create({
        data: {
          userId: args.adminId,
          action: 'USER_CREATE',
          entityType: 'User',
          entityId: user.id,
          newValues: {
            email: user.email,
            role: user.role,
            isActive: user.isActive,
          },
        },
      });

      return user;
    });

    return serializeAdminUser(created);
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'P2002') {
      throw new Error('EMAIL_ALREADY_EXISTS');
    }
    throw err;
  }
}

export async function updateAdminUser(args: {
  adminId: string;
  targetUserId: string;
  input: AdminUserUpdateInput;
}): Promise<AdminUserItem> {
  const existing = await db.user.findUnique({
    where: { id: args.targetUserId },
    select: USER_PUBLIC_SELECT,
  });
  if (!existing) {
    throw new Error('USER_NOT_FOUND');
  }

  if (existing.id === args.adminId) {
    if (args.input.isActive === false) {
      throw new Error('CANNOT_DEACTIVATE_SELF');
    }
    if (args.input.role !== undefined && args.input.role !== 'ADMIN') {
      throw new Error('CANNOT_DEMOTE_SELF');
    }
  }

  const nextPasswordHash =
    args.input.newPassword !== undefined ? await hashPassword(args.input.newPassword) : undefined;
  const shouldRevokeSessions =
    args.input.isActive === false || args.input.newPassword !== undefined;

  const updated = await db.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: existing.id },
      data: {
        ...(args.input.role !== undefined ? { role: args.input.role } : {}),
        ...(args.input.isActive !== undefined ? { isActive: args.input.isActive } : {}),
        ...(nextPasswordHash !== undefined ? { passwordHash: nextPasswordHash } : {}),
      },
      select: USER_PUBLIC_SELECT,
    });

    if (shouldRevokeSessions) {
      await tx.refreshToken.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: args.adminId,
        action: nextPasswordHash !== undefined ? 'USER_RESET_PASSWORD' : 'USER_UPDATE',
        entityType: 'User',
        entityId: user.id,
        oldValues: {
          role: existing.role,
          isActive: existing.isActive,
        },
        newValues: {
          role: user.role,
          isActive: user.isActive,
          passwordReset: nextPasswordHash !== undefined,
          sessionsRevoked: shouldRevokeSessions,
        },
      },
    });

    return user;
  });

  return serializeAdminUser(updated);
}

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'passwordHash',
  'newPassword',
  'token',
  'tokenHash',
  'refreshToken',
  'accessToken',
  'filePath',
  'fileName',
]);

function scrubSensitiveJson(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSensitiveJson(item));
  }
  if (typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_AUDIT_KEYS.has(k)) {
        continue;
      }
      if (k === 'accountNumber' && typeof v === 'string') {
        cleaned[k] = maskAccountNumber(v);
        continue;
      }
      cleaned[k] = scrubSensitiveJson(v);
    }
    return cleaned;
  }
  return value;
}

export async function listAdminAuditLogs(
  query: AdminAuditLogsQuery,
): Promise<AdminAuditLogItem[]> {
  const logs = await db.auditLog.findMany({
    where: {
      ...(query.entityType ? { entityType: query.entityType } : {}),
    },
    take: query.limit,
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: { email: true },
      },
    },
  });

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    userId: log.userId,
    actorEmail: log.user ? log.user.email : null,
    oldValues: scrubSensitiveJson(log.oldValues),
    newValues: scrubSensitiveJson(log.newValues),
    createdAt: log.createdAt.toISOString(),
  }));
}

const SAFE_PROOF_FILENAME_REGEX = /^[0-9a-f]{32}\.(jpg|png|webp)$/;

export async function deleteCancelledAdminOrder(params: {
  adminId: string;
  orderId: string;
}): Promise<AdminDeleteOrderResponse> {
  const { result, proofFilePaths } = await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: params.orderId },
      select: {
        id: true,
        status: true,
        totalAmount: true,
        weekStart: true,
        payment: {
          select: {
            paymentProofs: {
              select: { filePath: true },
            },
          },
        },
      },
    });

    if (!order) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (order.status !== 'CANCELLED' && order.status !== 'EXPIRED') {
      throw new Error('ORDER_NOT_DELETABLE');
    }

    const filePaths = (order.payment?.paymentProofs ?? []).map((p) => p.filePath);

    await tx.order.delete({ where: { id: order.id } });

    await tx.auditLog.create({
      data: {
        userId: params.adminId,
        action: 'ADMIN_ORDER_DELETED',
        entityType: 'Order',
        entityId: order.id,
        oldValues: {
          status: order.status,
          totalAmount: order.totalAmount,
          weekStart: order.weekStart.toISOString(),
        },
        newValues: { deleted: true },
      },
    });

    return {
      result: { deleted: true as const, id: order.id },
      proofFilePaths: filePaths,
    };
  });

  for (const fileName of proofFilePaths) {
    if (!SAFE_PROOF_FILENAME_REGEX.test(fileName)) continue;
    try {
      await unlink(join(PAYMENT_PROOF_DIR, fileName));
    } catch {
      // Abaikan jika file bukti sudah terhapus dari disk
    }
  }

  return result;
}
