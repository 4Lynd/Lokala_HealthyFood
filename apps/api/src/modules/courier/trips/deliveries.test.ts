import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { CourierDeliveriesResponseSchema } from '@lokala/shared';
import { hashPassword } from '../../../lib/auth';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const PASSWORD = 'TestPassword123!';
const COURIER_A_EMAIL = 'deliveries-test-courier-a@example.com';
const COURIER_B_EMAIL = 'deliveries-test-courier-b@example.com';
const CUSTOMER_A_EMAIL = 'deliveries-test-cust-a@example.com';
const CUSTOMER_B_EMAIL = 'deliveries-test-cust-b@example.com';
const USER_EMAIL = 'deliveries-test-user@example.com';

const WEEK_START = new Date('2027-05-03T00:00:00Z'); // Senin
const WEEK_END = new Date('2027-05-09T23:59:59Z');
const MONDAY = '2027-05-03';
const T_IN_LUNCH_WINDOW = '2027-05-03T10:30:00+07:00';

let tokens = { courierA: '', courierB: '', user: '' };
let courierAId = '';
let courierBId = '';
let packageId = '';
let orderLunchReadyId = '';
let orderDayLunchReadyId = '';
let orderDayDinnerReadyId = '';
let orderDayCancelledId = '';
let orderDayCourierBId = '';

async function request(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await app.fetch(new Request(`http://localhost/api/v1${path}`, init));
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

async function login(email: string): Promise<string> {
  const res = await request('POST', '/login', undefined, { email, password: PASSWORD });
  return (res.body as { accessToken: string }).accessToken;
}

async function cleanup(): Promise<void> {
  const emails = [
    COURIER_A_EMAIL,
    COURIER_B_EMAIL,
    CUSTOMER_A_EMAIL,
    CUSTOMER_B_EMAIL,
    USER_EMAIL,
  ];
  const trips = await db.trip.findMany({
    where: { courier: { email: { in: emails } } },
    select: { id: true },
  });
  const tripIds = trips.map((t) => t.id);
  if (tripIds.length > 0) {
    await db.routeOption.deleteMany({ where: { tripId: { in: tripIds } } });
    await db.tripStop.deleteMany({ where: { tripId: { in: tripIds } } });
    await db.trip.deleteMany({ where: { id: { in: tripIds } } });
  }
  await db.courierAssignment.deleteMany({
    where: { courier: { email: { in: emails } } },
  });
  await db.order.deleteMany({
    where: { user: { email: { in: emails } } },
  });
  await db.address.deleteMany({
    where: { user: { email: { in: emails } } },
  });
  await db.weeklyPackage.deleteMany({ where: { name: 'Paket Deliveries Test' } });
  await db.user.deleteMany({ where: { email: { in: emails } } });
}

describe('GET /courier/deliveries (K-01)', () => {
  beforeAll(async () => {
    const mod = await import('../../../index');
    app = mod.default;
    await cleanup();

    await db.setting.upsert({
      where: { key: 'depot_location' },
      create: { key: 'depot_location', value: { latitude: -7.5666, longitude: 110.8283 } },
      update: {},
    });

    const passwordHash = await hashPassword(PASSWORD);
    const courierA = await db.user.create({
      data: { email: COURIER_A_EMAIL, passwordHash, role: 'COURIER', name: 'Kurir A' },
    });
    const courierB = await db.user.create({
      data: { email: COURIER_B_EMAIL, passwordHash, role: 'COURIER', name: 'Kurir B' },
    });
    const custA = await db.user.create({
      data: {
        email: CUSTOMER_A_EMAIL,
        passwordHash,
        role: 'USER',
        name: 'Budi Santoso',
        phone: '081234567890',
      },
    });
    const custB = await db.user.create({
      data: {
        email: CUSTOMER_B_EMAIL,
        passwordHash,
        role: 'USER',
        name: 'Siti Aminah',
        phone: '081298765432',
      },
    });
    await db.user.create({
      data: { email: USER_EMAIL, passwordHash, role: 'USER', name: 'User Biasa' },
    });

    courierAId = courierA.id;
    courierBId = courierB.id;

    await db.address.create({
      data: {
        userId: custA.id,
        label: 'Rumah Budi',
        street: 'Jl. Slamet Riyadi 10',
        city: 'Surakarta',
        postalCode: '57141',
        note: 'Pager hijau',
        latitude: -7.571,
        longitude: 110.82,
        isDefault: true,
      },
    });
    await db.address.create({
      data: {
        userId: custB.id,
        label: 'Kantor Siti',
        street: 'Jl. Adi Sucipto 22',
        city: 'Surakarta',
        postalCode: '57144',
        latitude: -7.55,
        longitude: 110.8,
        isDefault: true,
      },
    });

    const pkg = await db.weeklyPackage.create({
      data: {
        name: 'Paket Deliveries Test',
        price: 240000,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
        isPublished: true,
      },
    });
    packageId = pkg.id;

    const orderA = await db.order.create({
      data: {
        userId: custA.id,
        weeklyPackageId: packageId,
        status: 'PAID',
        totalAmount: 240000,
        deliveryFee: 0,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
      },
    });
    orderLunchReadyId = orderA.id;

    const odLunch = await db.orderDay.create({
      data: {
        orderId: orderA.id,
        dayOfWeek: 1,
        mealSlot: 'LUNCH',
        quantity: 2,
        status: 'READY',
        dayPrice: 40000,
        note: 'Tanpa sambal',
      },
    });
    const odDinner = await db.orderDay.create({
      data: {
        orderId: orderA.id,
        dayOfWeek: 1,
        mealSlot: 'DINNER',
        quantity: 3,
        status: 'READY',
        dayPrice: 40000,
      },
    });
    const odCancelled = await db.orderDay.create({
      data: {
        orderId: orderA.id,
        dayOfWeek: 2,
        mealSlot: 'LUNCH',
        quantity: 1,
        status: 'CANCELLED',
        dayPrice: 40000,
      },
    });

    const orderB = await db.order.create({
      data: {
        userId: custB.id,
        weeklyPackageId: packageId,
        status: 'PAID',
        totalAmount: 240000,
        deliveryFee: 0,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
      },
    });
    const odB = await db.orderDay.create({
      data: {
        orderId: orderB.id,
        dayOfWeek: 1,
        mealSlot: 'LUNCH',
        quantity: 1,
        status: 'READY',
        dayPrice: 40000,
      },
    });

    orderDayLunchReadyId = odLunch.id;
    orderDayDinnerReadyId = odDinner.id;
    orderDayCancelledId = odCancelled.id;
    orderDayCourierBId = odB.id;

    await db.courierAssignment.createMany({
      data: [
        { orderId: orderA.id, orderDayId: odLunch.id, courierId: courierAId },
        { orderId: orderA.id, orderDayId: odDinner.id, courierId: courierAId },
        { orderId: orderA.id, orderDayId: odCancelled.id, courierId: courierAId },
        { orderId: orderB.id, orderDayId: odB.id, courierId: courierBId },
      ],
    });

    tokens = {
      courierA: await login(COURIER_A_EMAIL),
      courierB: await login(COURIER_B_EMAIL),
      user: await login(USER_EMAIL),
    };
  });

  afterAll(async () => {
    vi.useRealTimers();
    await cleanup();
    await db.$disconnect();
  });

  it('menolak tanpa token (401), peran non-COURIER (403), dan tanggal tidak valid (400)', async () => {
    const noAuth = await request('GET', `/courier/deliveries?date=${MONDAY}`);
    expect(noAuth.status).toBe(401);

    const userRes = await request('GET', `/courier/deliveries?date=${MONDAY}`, tokens.user);
    expect(userRes.status).toBe(403);

    const badDate = await request('GET', '/courier/deliveries?date=bukan-tanggal', tokens.courierA);
    expect(badDate.status).toBe(400);
  });

  it('mengembalikan daftar pengantaran per sesi milik kurir saja, menyembunyikan telepon sebelum trip aktif', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(T_IN_LUNCH_WINDOW));
    const courierAToken = await login(COURIER_A_EMAIL);

    const res = await request('GET', `/courier/deliveries?date=${MONDAY}`, courierAToken);
    expect(res.status).toBe(200);

    const parsed = CourierDeliveriesResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.date).toBe(MONDAY);
    expect(parsed.data.sessions).toHaveLength(2);

    const lunch = parsed.data.sessions.find((s) => s.slot === 'LUNCH');
    const dinner = parsed.data.sessions.find((s) => s.slot === 'DINNER');
    expect(lunch).toBeDefined();
    expect(dinner).toBeDefined();

    // LUNCH: hanya orderDay milik courierA (bukan courierB), bukan CANCELLED
    expect(lunch?.totalStops).toBe(1);
    expect(lunch?.totalBoxes).toBe(2);
    expect(lunch?.readyCount).toBe(1);
    expect(lunch?.canStartTrip).toBe(true);
    expect(lunch?.trip).toBeNull();
    expect(lunch?.items[0]?.orderDayId).toBe(orderDayLunchReadyId);
    expect(lunch?.items[0]?.orderId).toBe(orderLunchReadyId);
    expect(lunch?.items[0]?.customerName).toBe('Budi Santoso');
    expect(lunch?.items[0]?.customerPhone).toBeNull();
    expect(lunch?.items[0]?.orderNote).toBe('Tanpa sambal');
    expect(lunch?.items[0]?.address?.note).toBe('Pager hijau');
    expect(lunch?.items[0]?.orderDayId).not.toBe(orderDayCourierBId);
    expect(lunch?.items[0]?.orderDayId).not.toBe(orderDayCancelledId);

    // DINNER: di luar jendela jam makan malam saat T_IN_LUNCH_WINDOW -> canStartTrip false
    expect(dinner?.totalStops).toBe(1);
    expect(dinner?.totalBoxes).toBe(3);
    expect(dinner?.canStartTrip).toBe(false);
    expect(dinner?.items[0]?.orderDayId).toBe(orderDayDinnerReadyId);
    expect(dinner?.items[0]?.customerPhone).toBeNull();
  });

  it('menampilkan customerPhone hanya pada sesi yang memiliki trip aktif milik kurir', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(T_IN_LUNCH_WINDOW));
    const courierAToken = await login(COURIER_A_EMAIL);
    const courierBToken = await login(COURIER_B_EMAIL);

    const startRes = await request('POST', '/courier/trips', courierAToken, {
      date: MONDAY,
      slot: 'LUNCH',
    });
    expect(startRes.status).toBe(201);

    const res = await request('GET', `/courier/deliveries?date=${MONDAY}`, courierAToken);
    expect(res.status).toBe(200);
    const parsed = CourierDeliveriesResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const lunch = parsed.data.sessions.find((s) => s.slot === 'LUNCH');
    const dinner = parsed.data.sessions.find((s) => s.slot === 'DINNER');

    expect(lunch?.trip?.status).toBe('SCHEDULED');
    expect(lunch?.canStartTrip).toBe(false);
    expect(lunch?.items[0]?.customerPhone).toBe('081234567890');
    expect(lunch?.items[0]?.stopId).toBeTruthy();

    // Sesi DINNER belum ada trip aktif -> telepon tetap null
    expect(dinner?.items[0]?.customerPhone).toBeNull();

    // Kurir B tidak melihat item atau telepon pelanggan milik Kurir A
    const resB = await request('GET', `/courier/deliveries?date=${MONDAY}`, courierBToken);
    expect(resB.status).toBe(200);
    const parsedB = CourierDeliveriesResponseSchema.safeParse(resB.body);
    expect(parsedB.success).toBe(true);
    if (!parsedB.success) return;
    const lunchB = parsedB.data.sessions.find((s) => s.slot === 'LUNCH');
    expect(lunchB?.items).toHaveLength(1);
    expect(lunchB?.items[0]?.orderDayId).toBe(orderDayCourierBId);
    expect(lunchB?.items[0]?.customerPhone).toBeNull();
  });
});
