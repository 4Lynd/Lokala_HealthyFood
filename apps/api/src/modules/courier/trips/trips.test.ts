import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PrismaClient } from '@lokala/db';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { hashPassword } from '../../../lib/auth';
import { MockRoutesProvider, type ComputeRouteRequest, type ComputedRoute, type RoutesProvider } from '../../../lib/routes';
import { setRoutesProvider } from './provider';
import { PROOF_DIR } from './proof-storage';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const PASSWORD = 'TestPassword123!';
const COURIER_A_EMAIL = 'trips-test-courier-a@example.com';
const COURIER_B_EMAIL = 'trips-test-courier-b@example.com';
const USER_EMAIL = 'trips-test-user@example.com';
const ADMIN_EMAIL = 'trips-test-admin@example.com';
const CHEF_EMAIL = 'trips-test-chef@example.com';

const WEEK_START = new Date('2027-04-05T00:00:00Z');
const WEEK_END = new Date('2027-04-11T23:59:59Z');
const MONDAY = '2027-04-05'; // dayOfWeek 1
const TUESDAY = '2027-04-06'; // dayOfWeek 2

// Jendela default (WIB): LUNCH kurir 10:00-12:00, DINNER kurir 15:00-18:00.
const T_IN_WINDOW = '2027-04-05T10:30:00+07:00';

let tokens = { courierA: '', courierB: '', user: '', admin: '', chef: '' };
let packageId = '';
let customerCounter = 0;
let loginCounter = 0;

class CountingProvider implements RoutesProvider {
  calls = 0;
  private readonly inner = new MockRoutesProvider();
  async computeRoute(request: ComputeRouteRequest): Promise<ComputedRoute> {
    this.calls += 1;
    return this.inner.computeRoute(request);
  }
}

class FailingProvider implements RoutesProvider {
  async computeRoute(): Promise<ComputedRoute> {
    throw new Error('Kuota habis');
  }
}

async function request(
  method: string,
  path: string,
  token: string | undefined,
  body?: unknown,
): Promise<{ status: number; body: unknown; headers: Headers; raw: Response }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const init: RequestInit = { method, headers };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await app.fetch(new Request(`http://localhost${path}`, init));
  const contentType = res.headers.get('content-type') ?? '';
  const parsed = contentType.includes('application/json') ? await res.json() : null;
  return { status: res.status, body: parsed, headers: res.headers, raw: res };
}

async function loginToken(email: string): Promise<string> {
  loginCounter += 1;
  const res = await app.fetch(
    new Request('http://localhost/api/v1/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-rate-limit-key': `trips-test-${loginCounter}` },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as { accessToken: string }).accessToken;
}

// Atur jam palsu (hanya Date) lalu login ulang agar token tetap berlaku pada jam itu.
async function at(iso: string): Promise<void> {
  vi.setSystemTime(new Date(iso));
  tokens = {
    courierA: await loginToken(COURIER_A_EMAIL),
    courierB: await loginToken(COURIER_B_EMAIL),
    user: await loginToken(USER_EMAIL),
    admin: await loginToken(ADMIN_EMAIL),
    chef: await loginToken(CHEF_EMAIL),
  };
}

async function cleanup(): Promise<void> {
  const proofs = await db.tripStop.findMany({
    where: { proofPhotoPath: { not: null }, trip: { courier: { email: { startsWith: 'trips-test-' } } } },
    select: { proofPhotoPath: true },
  });
  for (const p of proofs) {
    if (p.proofPhotoPath) {
      try {
        await unlink(join(PROOF_DIR, p.proofPhotoPath));
      } catch {
        // sudah tidak ada
      }
    }
  }
  await db.refreshToken.deleteMany({ where: { user: { email: { startsWith: 'trips-test-' } } } });
  await db.user.deleteMany({ where: { email: { startsWith: 'trips-test-' } } });
  await db.weeklyPackage.deleteMany({ where: { id: { startsWith: 'trips-test-' } } });
  await db.statusLog.deleteMany({});
}

interface Fixture {
  orderDayId: string;
  orderId: string;
}

// Satu pelanggan baru (alamat default sendiri) + order PAID + OrderDay + penugasan ke kurir.
async function createFixture(opts: {
  courierEmail: string;
  dayOfWeek: number;
  mealSlot: 'LUNCH' | 'DINNER';
  status: 'READY' | 'IN_PRODUCTION';
  quantity?: number;
}): Promise<Fixture> {
  customerCounter += 1;
  const n = customerCounter;
  const customer = await db.user.create({
    data: {
      email: `trips-test-cust-${n}@example.com`,
      passwordHash: 'x',
      role: 'USER',
      addresses: {
        create: {
          label: 'Rumah',
          street: `Jl. Uji ${n}`,
          city: 'Surakarta',
          postalCode: '57100',
          latitude: -7.5666 + n * 0.01,
          longitude: 110.8167 + (n % 3) * 0.02 - n * 0.005,
          isDefault: true,
        },
      },
    },
  });
  const courier = await db.user.findUnique({ where: { email: opts.courierEmail } });
  if (!courier) throw new Error('Kurir uji tidak ditemukan');
  const order = await db.order.create({
    data: {
      userId: customer.id,
      weeklyPackageId: packageId,
      status: 'PAID',
      totalAmount: 35000,
      deliveryFee: 0,
      weekStart: WEEK_START,
      weekEnd: WEEK_END,
      orderDays: {
        create: {
          dayOfWeek: opts.dayOfWeek,
          mealSlot: opts.mealSlot,
          quantity: opts.quantity ?? 1,
          status: opts.status,
          dayPrice: 35000,
          deliveryFee: 0,
        },
      },
    },
    include: { orderDays: true },
  });
  const orderDay = order.orderDays[0];
  if (!orderDay) throw new Error('OrderDay uji tidak terbentuk');
  await db.courierAssignment.create({
    data: { orderId: order.id, orderDayId: orderDay.id, courierId: courier.id },
  });
  return { orderDayId: orderDay.id, orderId: order.id };
}

function jpegFile(name = 'bukti.jpg'): File {
  return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00])], name, {
    type: 'image/jpeg',
  });
}

function stopForm(status: string, extra: { reason?: string; photo?: File } = {}): FormData {
  const form = new FormData();
  form.set('status', status);
  if (extra.reason !== undefined) form.set('reason', extra.reason);
  if (extra.photo) form.set('photo', extra.photo);
  return form;
}

interface CreatedTrip {
  trip: { id: string; status: string; date: string; mealSlot: string };
  stops: Array<{
    id: string;
    orderDayId: string;
    stopOrder: number;
    mealSlot: string;
    quantity: number;
    status: string;
  }>;
  routes: Array<{ option: string; estimated: boolean; stopIds: string[]; totalDistanceMeters: number; polyline: string | null }>;
  skipped: Array<{ orderDayId: string; reason: string }>;
}

describe('Trip kurir (P9 Tahap 2)', () => {
  const state: {
    tripA?: CreatedTrip;
    readyOne?: Fixture;
    readyTwoBoxes?: Fixture;
    notReady?: Fixture;
  } = {};
  const counting = new CountingProvider();

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars!!';
    const mod = await import('../../../index');
    app = mod.app;

    await cleanup();
    const passwordHash = await hashPassword(PASSWORD);
    const base = [
      { email: COURIER_A_EMAIL, role: 'COURIER' as const },
      { email: COURIER_B_EMAIL, role: 'COURIER' as const },
      { email: USER_EMAIL, role: 'USER' as const },
      { email: ADMIN_EMAIL, role: 'ADMIN' as const },
      { email: CHEF_EMAIL, role: 'CHEF' as const },
    ];
    for (const u of base) {
      await db.user.create({ data: { email: u.email, passwordHash, role: u.role, isActive: true } });
    }
    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'trips-test-package',
        name: 'trips-test-paket',
        price: 35000,
        isPublished: true,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
        deliveryDays: 6,
      },
    });
    packageId = pkg.id;

    await db.setting.upsert({
      where: { key: 'depot' },
      update: {},
      create: {
        key: 'depot',
        value: { name: 'Dapur Test', latitude: -7.5755, longitude: 110.8243 },
        description: 'Titik dapur untuk test',
      },
    });

    state.readyOne = await createFixture({ courierEmail: COURIER_A_EMAIL, dayOfWeek: 1, mealSlot: 'LUNCH', status: 'READY' });
    state.readyTwoBoxes = await createFixture({
      courierEmail: COURIER_A_EMAIL,
      dayOfWeek: 1,
      mealSlot: 'LUNCH',
      status: 'READY',
      quantity: 2,
    });
    state.notReady = await createFixture({
      courierEmail: COURIER_A_EMAIL,
      dayOfWeek: 1,
      mealSlot: 'LUNCH',
      status: 'IN_PRODUCTION',
    });

    vi.useFakeTimers({ toFake: ['Date'] });
    setRoutesProvider(counting);
    await at(T_IN_WINDOW);
  });

  afterAll(async () => {
    vi.useRealTimers();
    setRoutesProvider(null);
    await cleanup();
    await db.$disconnect();
  });

  describe('akses dan peran', () => {
    it('tanpa token -> 401', async () => {
      const res = await request('POST', '/api/v1/courier/trips', undefined, { date: MONDAY, slot: 'LUNCH' });
      expect(res.status).toBe(401);
    });

    it('USER, ADMIN, CHEF -> 403', async () => {
      for (const token of [tokens.user, tokens.admin, tokens.chef]) {
        const res = await request('POST', '/api/v1/courier/trips', token, { date: MONDAY, slot: 'LUNCH' });
        expect(res.status).toBe(403);
        expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
      }
    });

    it('peran lain tidak bisa mengakses rute, pilih rute, stop, selesai, dan foto (403)', async () => {
      for (const [method, path] of [
        ['GET', '/api/v1/courier/trips/x/routes'],
        ['POST', '/api/v1/courier/trips/x/select-route'],
        ['POST', '/api/v1/courier/trips/x/complete'],
        ['PATCH', '/api/v1/courier/stops/x'],
        ['GET', '/api/v1/courier/stops/x/proof'],
      ] as const) {
        const res = await request(method, path, tokens.admin, method === 'GET' ? undefined : {});
        expect(res.status).toBe(403);
      }
    });

    it('input salah -> 400', async () => {
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: '5-4-2027', slot: 'LUNCH' });
      expect(res.status).toBe(400);
      const res2 = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'BREAKFAST' });
      expect(res2.status).toBe(400);
    });
  });

  describe('jendela Mulai Trip (courierStart-courierEnd WIB)', () => {
    it('ditolak 409 sebelum courierStart dan tepat di courierEnd/sesudahnya', async () => {
      for (const iso of ['2027-04-05T09:59:00+07:00', '2027-04-05T12:00:00+07:00', '2027-04-05T13:00:00+07:00']) {
        await at(iso);
        const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'LUNCH' });
        expect(res.status).toBe(409);
        expect((res.body as { error: { code: string } }).error.code).toBe('CONFLICT');
      }
      expect(await db.trip.count({ where: { courier: { email: COURIER_A_EMAIL } } })).toBe(0);
    });

    it('sesi DINNER ditolak pada jendela LUNCH', async () => {
      await at(T_IN_WINDOW);
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'DINNER' });
      expect(res.status).toBe(409);
    });

    it('tanggal lain (bukan hari ini) ditolak', async () => {
      await at(T_IN_WINDOW);
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: TUESDAY, slot: 'LUNCH' });
      expect(res.status).toBe(409);
    });

    it('tepat di courierStart diizinkan: tanpa pengantaran READY -> 409 bukan karena jendela', async () => {
      await at('2027-04-05T15:00:00+07:00');
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'DINNER' });
      expect(res.status).toBe(409);
      expect((res.body as { error: { message: string } }).error.message).toMatch(/READY/);
      await at(T_IN_WINDOW);
    });
  });

  describe('POST /courier/trips (Mulai Trip)', () => {
    it('membuat trip dari penugasan READY milik kurir: stop memuat mealSlot dan quantity, 4 opsi tersimpan', async () => {
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'LUNCH' });
      expect(res.status).toBe(201);
      const body = res.body as CreatedTrip;
      state.tripA = body;

      expect(body.trip.status).toBe('SCHEDULED');
      expect(body.trip.mealSlot).toBe('LUNCH');
      expect(body.stops.length).toBe(2);
      for (const s of body.stops) {
        expect(s.mealSlot).toBe('LUNCH');
        expect(s.status).toBe('PENDING');
      }
      const byOrderDay = new Map(body.stops.map((s) => [s.orderDayId, s]));
      expect(byOrderDay.get(state.readyOne?.orderDayId ?? '')?.quantity).toBe(1);
      expect(byOrderDay.get(state.readyTwoBoxes?.orderDayId ?? '')?.quantity).toBe(2);

      expect(body.skipped.map((s) => s.orderDayId)).toEqual([state.notReady?.orderDayId]);
      expect(body.skipped[0]?.reason).toMatch(/IN_PRODUCTION/);

      expect(body.routes.map((r) => r.option)).toEqual(['A', 'B', 'C', 'D']);
      for (const r of body.routes) {
        expect(r.estimated).toBe(false);
        expect(r.stopIds.length).toBe(2);
        expect(r.totalDistanceMeters).toBeGreaterThan(0);
        expect(r.polyline).toBeTruthy();
      }

      expect(await db.routeOption.count({ where: { tripId: body.trip.id } })).toBe(4);
      const stopRows = await db.tripStop.findMany({ where: { tripId: body.trip.id } });
      expect(stopRows.map((s) => s.quantity).sort()).toEqual([1, 2]);
      const log = await db.statusLog.findFirst({ where: { entityType: 'Trip', entityId: body.trip.id } });
      expect(log?.newStatus).toBe('SCHEDULED');
    });

    it('trip kedua untuk (kurir, tanggal, sesi) yang sama -> 409', async () => {
      const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: MONDAY, slot: 'LUNCH' });
      expect(res.status).toBe(409);
    });

    it('dua Mulai Trip bersamaan hanya satu yang berhasil', async () => {
      await createFixture({ courierEmail: COURIER_B_EMAIL, dayOfWeek: 1, mealSlot: 'LUNCH', status: 'READY' });
      const [r1, r2] = await Promise.all([
        request('POST', '/api/v1/courier/trips', tokens.courierB, { date: MONDAY, slot: 'LUNCH' }),
        request('POST', '/api/v1/courier/trips', tokens.courierB, { date: MONDAY, slot: 'LUNCH' }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([201, 409]);
      expect(await db.trip.count({ where: { courier: { email: COURIER_B_EMAIL } } })).toBe(1);
    });

    it('provider gagal -> empat opsi tetap tersimpan dengan estimated=true (fallback haversine)', async () => {
      await createFixture({ courierEmail: COURIER_A_EMAIL, dayOfWeek: 2, mealSlot: 'LUNCH', status: 'READY' });
      await createFixture({ courierEmail: COURIER_A_EMAIL, dayOfWeek: 2, mealSlot: 'LUNCH', status: 'READY' });
      await at('2027-04-06T10:30:00+07:00');
      setRoutesProvider(new FailingProvider());
      try {
        const res = await request('POST', '/api/v1/courier/trips', tokens.courierA, { date: TUESDAY, slot: 'LUNCH' });
        expect(res.status).toBe(201);
        const body = res.body as CreatedTrip;
        expect(body.routes.length).toBe(4);
        expect(body.routes.every((r) => r.estimated)).toBe(true);
        const stored = await request('GET', `/api/v1/courier/trips/${body.trip.id}/routes`, tokens.courierA);
        const storedRoutes = (stored.body as { routes: CreatedTrip['routes'] }).routes;
        expect(storedRoutes.every((r) => r.estimated)).toBe(true);
      } finally {
        setRoutesProvider(counting);
        await at(T_IN_WINDOW);
      }
    });
  });

  describe('GET /courier/trips/:id/routes', () => {
    it('membaca opsi tersimpan tanpa memanggil provider lagi', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const before = counting.calls;
      const res = await request('GET', `/api/v1/courier/trips/${tripId}/routes`, tokens.courierA);
      expect(res.status).toBe(200);
      const body = res.body as { routes: CreatedTrip['routes'] };
      expect(body.routes.map((r) => r.option)).toEqual(['A', 'B', 'C', 'D']);
      expect(counting.calls).toBe(before);
    });

    it('trip milik kurir lain -> 404 (IDOR)', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const res = await request('GET', `/api/v1/courier/trips/${tripId}/routes`, tokens.courierB);
      expect(res.status).toBe(404);
    });

    it('id tidak ada -> 404', async () => {
      const res = await request('GET', '/api/v1/courier/trips/tidak-ada/routes', tokens.courierA);
      expect(res.status).toBe(404);
    });
  });

  describe('IDOR kurir lain -> 404', () => {
    it('select-route, complete, PATCH stop, dan foto trip kurir lain', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const stopId = state.tripA?.stops[0]?.id ?? '';
      expect((await request('POST', `/api/v1/courier/trips/${tripId}/select-route`, tokens.courierB, { option: 'A' })).status).toBe(404);
      expect((await request('POST', `/api/v1/courier/trips/${tripId}/complete`, tokens.courierB, {})).status).toBe(404);
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierB, stopForm('FAILED', { reason: 'x' }))).status).toBe(404);
      expect((await request('GET', `/api/v1/courier/stops/${stopId}/proof`, tokens.courierB)).status).toBe(404);
      const row = await db.tripStop.findUnique({ where: { id: stopId } });
      expect(row?.status).toBe('PENDING');
    });
  });

  describe('select-route', () => {
    it('opsi tidak valid -> 400', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const res = await request('POST', `/api/v1/courier/trips/${tripId}/select-route`, tokens.courierA, { option: 'Z' });
      expect(res.status).toBe(400);
    });

    it('stop belum bisa diubah sebelum trip dimulai (SCHEDULED) -> 409', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      const res = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('FAILED', { reason: 'x' }));
      expect(res.status).toBe(409);
    });

    it('memilih opsi B: trip IN_PROGRESS, urutan stop mengikuti opsi, OrderDay OUT_FOR_DELIVERY, status log', async () => {
      const trip = state.tripA;
      if (!trip) throw new Error('trip belum dibuat');
      const res = await request('POST', `/api/v1/courier/trips/${trip.trip.id}/select-route`, tokens.courierA, { option: 'B' });
      expect(res.status).toBe(200);

      const row = await db.trip.findUnique({ where: { id: trip.trip.id } });
      expect(row?.status).toBe('IN_PROGRESS');
      expect(row?.selectedRoute).toBe('B');
      expect(row?.startedAt).not.toBeNull();

      const chosen = trip.routes.find((r) => r.option === 'B');
      const stops = await db.tripStop.findMany({ where: { tripId: trip.trip.id }, orderBy: { stopOrder: 'asc' } });
      expect(stops.map((s) => s.id)).toEqual(chosen?.stopIds);

      const days = await db.orderDay.findMany({ where: { id: { in: stops.map((s) => s.orderDayId) } } });
      expect(days.every((d) => d.status === 'OUT_FOR_DELIVERY')).toBe(true);
      const notReady = await db.orderDay.findUnique({ where: { id: state.notReady?.orderDayId ?? '' } });
      expect(notReady?.status).toBe('IN_PRODUCTION');

      const tripLog = await db.statusLog.findFirst({ where: { entityType: 'Trip', entityId: trip.trip.id, newStatus: 'IN_PROGRESS' } });
      expect(tripLog?.oldStatus).toBe('SCHEDULED');
      const dayLogs = await db.statusLog.count({ where: { entityType: 'OrderDay', newStatus: 'OUT_FOR_DELIVERY', entityId: { in: stops.map((s) => s.orderDayId) } } });
      expect(dayLogs).toBe(2);
    });

    it('memilih lagi setelah dimulai -> 409', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const res = await request('POST', `/api/v1/courier/trips/${tripId}/select-route`, tokens.courierA, { option: 'A' });
      expect(res.status).toBe(409);
    });

    it('dua pilihan bersamaan hanya satu yang lolos', async () => {
      const tripB = await db.trip.findFirst({ where: { courier: { email: COURIER_B_EMAIL } } });
      if (!tripB) throw new Error('trip kurir B tidak ada');
      const [r1, r2] = await Promise.all([
        request('POST', `/api/v1/courier/trips/${tripB.id}/select-route`, tokens.courierB, { option: 'A' }),
        request('POST', `/api/v1/courier/trips/${tripB.id}/select-route`, tokens.courierB, { option: 'C' }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    });
  });

  describe('PATCH /courier/stops/:id', () => {
    it('DELIVERED tanpa foto -> 400', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      const res = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('DELIVERED'));
      expect(res.status).toBe(400);
    });

    it('foto bertipe salah (magic bytes) dan terlalu besar -> 400', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      const fake = new File([new TextEncoder().encode('bukan gambar')], 'a.jpg', { type: 'image/jpeg' });
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('DELIVERED', { photo: fake }))).status).toBe(400);
      const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'b.jpg', { type: 'image/jpeg' });
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('DELIVERED', { photo: big }))).status).toBe(400);
    });

    it('FAILED tanpa alasan -> 400; status selain DELIVERED/FAILED -> 400', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('FAILED'))).status).toBe(400);
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('FAILED', { reason: '   ' }))).status).toBe(400);
      expect((await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('PENDING'))).status).toBe(400);
      const row = await db.tripStop.findUnique({ where: { id: stopId } });
      expect(row?.status).toBe('PENDING');
    });

    it('trip belum bisa diselesaikan selama ada stop PENDING -> 409', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const res = await request('POST', `/api/v1/courier/trips/${tripId}/complete`, tokens.courierA, {});
      expect(res.status).toBe(409);
    });

    it('DELIVERED dengan foto: tersimpan, OrderDay DELIVERED, status log, foto bisa dibaca pemilik', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      const res = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('DELIVERED', { photo: jpegFile() }));
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain('delivery-proofs');

      const row = await db.tripStop.findUnique({ where: { id: stopId } });
      expect(row?.status).toBe('DELIVERED');
      expect(row?.proofPhotoPath).toMatch(/^[0-9a-f]{32}\.jpg$/);
      expect(row?.deliveredAt).not.toBeNull();
      const day = await db.orderDay.findUnique({ where: { id: row?.orderDayId ?? '' } });
      expect(day?.status).toBe('DELIVERED');
      const stopLog = await db.statusLog.findFirst({ where: { entityType: 'TripStop', entityId: stopId } });
      expect(stopLog?.newStatus).toBe('DELIVERED');

      const proof = await request('GET', `/api/v1/courier/stops/${stopId}/proof`, tokens.courierA);
      expect(proof.status).toBe(200);
      expect(proof.headers.get('content-type')).toBe('image/jpeg');
      const bytes = new Uint8Array(await proof.raw.arrayBuffer());
      expect(bytes[0]).toBe(0xff);
      expect(bytes[1]).toBe(0xd8);
    });

    it('DELIVERED/FAILED tidak bisa kembali atau diubah lagi -> 409', async () => {
      const stopId = state.tripA?.stops[0]?.id ?? '';
      const again = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('FAILED', { reason: 'salah tekan' }));
      expect(again.status).toBe(409);
      const same = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('DELIVERED', { photo: jpegFile() }));
      expect(same.status).toBe(409);
      const row = await db.tripStop.findUnique({ where: { id: stopId } });
      expect(row?.status).toBe('DELIVERED');
    });

    it('FAILED dengan alasan (foto opsional) -> 200, alasan tersimpan, OrderDay FAILED', async () => {
      const stopId = state.tripA?.stops[1]?.id ?? '';
      const res = await request('PATCH', `/api/v1/courier/stops/${stopId}`, tokens.courierA, stopForm('FAILED', { reason: 'Pelanggan tidak di rumah' }));
      expect(res.status).toBe(200);
      const row = await db.tripStop.findUnique({ where: { id: stopId } });
      expect(row?.status).toBe('FAILED');
      expect(row?.failedReason).toBe('Pelanggan tidak di rumah');
      const day = await db.orderDay.findUnique({ where: { id: row?.orderDayId ?? '' } });
      expect(day?.status).toBe('FAILED');
    });

    it('dua PATCH bersamaan pada stop yang sama hanya satu yang berhasil', async () => {
      const tripB = await db.trip.findFirst({ where: { courier: { email: COURIER_B_EMAIL } }, include: { tripStops: true } });
      const stop = tripB?.tripStops[0];
      if (!stop) throw new Error('stop kurir B tidak ada');
      const [r1, r2] = await Promise.all([
        request('PATCH', `/api/v1/courier/stops/${stop.id}`, tokens.courierB, stopForm('DELIVERED', { photo: jpegFile('1.jpg') })),
        request('PATCH', `/api/v1/courier/stops/${stop.id}`, tokens.courierB, stopForm('DELIVERED', { photo: jpegFile('2.jpg') })),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    });

    it('stop dari trip yang selesai tidak bisa diubah', async () => {
      const trip = state.tripA;
      if (!trip) throw new Error('trip belum dibuat');
      const done = await request('POST', `/api/v1/courier/trips/${trip.trip.id}/complete`, tokens.courierA, {});
      expect(done.status).toBe(200);
      const row = await db.trip.findUnique({ where: { id: trip.trip.id } });
      expect(row?.status).toBe('COMPLETED');
      expect(row?.completedAt).not.toBeNull();
      const log = await db.statusLog.findFirst({ where: { entityType: 'Trip', entityId: trip.trip.id, newStatus: 'COMPLETED' } });
      expect(log?.oldStatus).toBe('IN_PROGRESS');

      for (const stop of trip.stops) {
        const res = await request('PATCH', `/api/v1/courier/stops/${stop.id}`, tokens.courierA, stopForm('FAILED', { reason: 'koreksi' }));
        expect(res.status).toBe(409);
      }
      const final = await db.tripStop.findMany({ where: { tripId: trip.trip.id }, orderBy: { stopOrder: 'asc' } });
      expect(final.map((s) => s.status).sort()).toEqual(['DELIVERED', 'FAILED']);
    });

    it('selesaikan trip dua kali -> 409', async () => {
      const tripId = state.tripA?.trip.id ?? '';
      const res = await request('POST', `/api/v1/courier/trips/${tripId}/complete`, tokens.courierA, {});
      expect(res.status).toBe(409);
    });
  });
});
