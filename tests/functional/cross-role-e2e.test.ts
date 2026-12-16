import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setRoutesProvider } from '../../apps/api/src/modules/courier/trips/provider';
import { MockRoutesProvider } from '../../apps/api/src/lib/routes';
import { PROOF_DIR } from '../../apps/api/src/modules/courier/trips/proof-storage';
import {
  apiRequest,
  cleanupUsersByEmails,
  createUserWithRole,
  db,
  loginAs,
  makeValidJpegFile,
  setupTestEnv,
  triggerMockWebhookPaid,
  type AppFetch,
} from './helpers';

const PREFIX = 'fqa-e2e-';
const EMAILS = {
  user: `${PREFIX}user@example.com`,
  admin: `${PREFIX}admin@example.com`,
  chef: `${PREFIX}chef@example.com`,
  courier: `${PREFIX}courier@example.com`,
};

let app: AppFetch;
let courierId = '';
let tokens = { user: '', admin: '', chef: '', courier: '' };
let packageId = '';
const proofFilesToDelete: string[] = [];

// Minggu 2027-07-05 (Senin) .. 2027-07-10 (Sabtu)
const WEEK_START = '2027-07-05T00:00:00Z';
const WEEK_END = '2027-07-10T23:59:59Z';
const TUESDAY_DATE = '2027-07-06';
const WEDNESDAY_DATE = '2027-07-07';

async function setTimeAndRelogin(isoWib: string): Promise<void> {
  vi.setSystemTime(new Date(isoWib));
  tokens = {
    user: await loginAs(app, EMAILS.user),
    admin: await loginAs(app, EMAILS.admin),
    chef: await loginAs(app, EMAILS.chef),
    courier: await loginAs(app, EMAILS.courier),
  };
}

describe('Functional QA: Alur Lintas Peran End-to-End (Pesan -> Bayar -> Masak -> Antar -> Refund)', () => {
  let savedDepot: unknown = null;
  let hadDepot = false;
  let savedFreeRadius: unknown = null;
  let hadFreeRadius = false;
  let savedFeePerKm: unknown = null;
  let hadFeePerKm = false;

  beforeAll(async () => {
    setupTestEnv();
    setRoutesProvider(new MockRoutesProvider());
    const mod = await import('../../apps/api/src/index');
    app = mod.app;

    await cleanupUsersByEmails(Object.values(EMAILS));

    await createUserWithRole(EMAILS.user, 'USER', 'Pelanggan E2E');
    await createUserWithRole(EMAILS.admin, 'ADMIN', 'Admin E2E');
    await createUserWithRole(EMAILS.chef, 'CHEF', 'Chef E2E');
    const c = await createUserWithRole(EMAILS.courier, 'COURIER', 'Kurir E2E');
    courierId = c.id;

    // Simpan settings lama
    for (const [key, setter] of [
      ['depot', (v: unknown) => ((hadDepot = true), (savedDepot = v))],
      ['free_delivery_radius_km', (v: unknown) => ((hadFreeRadius = true), (savedFreeRadius = v))],
      ['delivery_fee_per_km', (v: unknown) => ((hadFeePerKm = true), (savedFeePerKm = v))],
    ] as const) {
      const row = await db.setting.findUnique({ where: { key } });
      if (row) setter(row.value);
    }

    vi.useFakeTimers({ toFake: ['Date'] });
    await setTimeAndRelogin('2027-07-05T08:00:00+07:00');

    // Admin atur depot Solo + ongkir (gratis 2 km, Rp 3.000/km setelahnya)
    const setRes = await apiRequest(app, 'PATCH', '/api/v1/admin/settings', {
      token: tokens.admin,
      body: {
        depot: {
          name: 'Dapur E2E Solo',
          address: 'Jl. Slamet Riyadi No. 1, Surakarta',
          latitude: -7.5666,
          longitude: 110.8166,
        },
        free_delivery_radius_km: 2,
        delivery_fee_per_km: 3000,
        max_delivery_radius_km: 30,
        default_courier_capacity: 10,
        order_cutoff_hours: 12,
        cancellation_window_hours: 12,
      },
    });
    expect(setRes.status).toBe(200);

    // User lengkapi profil dan pasang alamat ~3.5 km dari depot (kena ongkir)
    const profRes = await apiRequest(app, 'PATCH', '/api/v1/me/profile', {
      token: tokens.user,
      body: {
        name: 'Pelanggan E2E',
        birthDate: '1994-03-15',
        gender: 'FEMALE',
        phone: '081999888777',
      },
    });
    expect(profRes.status).toBe(200);

    const addrRes = await apiRequest(app, 'PUT', '/api/v1/me/address', {
      token: tokens.user,
      body: {
        label: 'Rumah E2E',
        street: 'Jl. Adi Sucipto No. 88',
        city: 'Surakarta',
        postalCode: '57143',
        note: 'Gerbang hijau sebelah warung',
        latitude: -7.5450,
        longitude: 110.7900,
      },
    });
    expect(addrRes.status).toBe(200);

    // Admin buat & publish paket mingguan untuk Selasa & Rabu (LUNCH & DINNER)
    const pkgDays = [2, 3].flatMap((dayOfWeek) =>
      (['LUNCH', 'DINNER'] as const).map((slot) => ({
        dayOfWeek,
        mealSlot: slot,
        menuName: `Menu Hari ${dayOfWeek} ${slot}`,
        dailyQuota: 20,
        price: slot === 'LUNCH' ? 40000 : 50000,
        packageItems: [{ menuItemName: `Lauk ${slot}`, itemPrice: 0 }],
      })),
    );
    const pkgRes = await apiRequest(app, 'POST', '/api/v1/admin/packages', {
      token: tokens.admin,
      body: {
        name: `${PREFIX}Paket Sehat Solo`,
        description: 'Paket uji lintas peran',
        price: 500000,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
        packageDays: pkgDays,
      },
    });
    expect(pkgRes.status).toBe(201);
    packageId = (pkgRes.body as { id: string }).id;

    const pubRes = await apiRequest(app, 'PATCH', `/api/v1/admin/packages/${packageId}/publish`, {
      token: tokens.admin,
    });
    expect(pubRes.status).toBe(200);
  });

  afterAll(async () => {
    vi.useRealTimers();
    for (const f of proofFilesToDelete) {
      await unlink(join(PROOF_DIR, f)).catch(() => {});
    }
    if (hadDepot) await db.setting.update({ where: { key: 'depot' }, data: { value: savedDepot as object } });
    if (hadFreeRadius) {
      await db.setting.update({
        where: { key: 'free_delivery_radius_km' },
        data: { value: savedFreeRadius as object },
      });
    }
    if (hadFeePerKm) {
      await db.setting.update({ where: { key: 'delivery_fee_per_km' }, data: { value: savedFeePerKm as object } });
    }
    if (packageId) {
      await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: packageId } } });
      await db.packageDay.deleteMany({ where: { weeklyPackageId: packageId } });
      await db.weeklyPackage.deleteMany({ where: { id: packageId } });
    }
    await cleanupUsersByEmails(Object.values(EMAILS));
  });

  it('Alur 1: User pesan & bayar -> Nota PDF -> Chef masak & siap -> Admin tugaskan -> Kurir antar + bukti foto -> Selesai', async () => {
    // 1. User buat pesanan Selasa LUNCH (qty 2) pada Senin 08:00 WIB (sebelum cut-off 20:00 WIB)
    await setTimeAndRelogin('2027-07-05T08:00:00+07:00');
    const orderRes = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: {
        weeklyPackageId: packageId,
        days: [{ dayOfWeek: 2, mealSlot: 'LUNCH', quantity: 2 }],
      },
    });
    if (orderRes.status !== 201) {
      throw new Error(`Order failed: ${orderRes.status} ${JSON.stringify(orderRes.body)}`);
    }
    expect(orderRes.status).toBe(201);
    const order = orderRes.body as {
      id: string;
      status: string;
      deliveryFee: number;
      totalAmount: number;
      orderDays: Array<{ id: string; dayPrice: number; quantity: number; deliveryFee: number }>;
    };
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.deliveryFee).toBeGreaterThan(0);
    expect(order.totalAmount).toBe(
      order.orderDays[0]!.dayPrice * order.orderDays[0]!.quantity + order.orderDays[0]!.deliveryFee,
    );
    const dayId = order.orderDays[0]!.id;

    // 2. User tambah catatan chef
    const noteRes = await apiRequest(app, 'PUT', `/api/v1/orders/${order.id}/days/${dayId}/note`, {
      token: tokens.user,
      body: { note: 'Tanpa sambal <script>alert(1)</script>' },
    });
    expect(noteRes.status).toBe(200);

    // 3. User bayar QRIS + webhook PAID
    const payRes = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/pay`, {
      token: tokens.user,
      body: { method: 'QRIS' },
    });
    expect(payRes.status).toBe(201);
    const payBody = payRes.body as { providerRef: string; amount: number };

    const whRes = await triggerMockWebhookPaid(app, {
      eventId: `${PREFIX}evt-flow1-${order.id}`,
      orderId: order.id,
      providerRef: payBody.providerRef,
      amount: payBody.amount,
    });
    expect(whRes.status).toBe(200);

    // 4. User unduh nota PDF via signed URL
    const invRes = await apiRequest(app, 'GET', `/api/v1/orders/${order.id}/invoice`, { token: tokens.user });
    expect(invRes.status).toBe(200);
    const invBody = invRes.body as { invoiceNo: string; signedUrl: string };
    expect(invBody.invoiceNo).toMatch(/^INV\/\d{4}\/\d{2}\/\d{6}$/);

    const dlUrl = new URL(invBody.signedUrl, 'http://localhost');
    const dlRes = await apiRequest(app, 'GET', `${dlUrl.pathname}${dlUrl.search}`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toContain('application/pdf');

    // 5. Chef lihat rekap Selasa & selesaikan masak
    await setTimeAndRelogin('2027-07-06T08:30:00+07:00');
    const recapRes = await apiRequest(app, 'GET', `/api/v1/chef/recap?date=${TUESDAY_DATE}`, {
      token: tokens.chef,
    });
    expect(recapRes.status).toBe(200);
    const recapBody = recapRes.body as {
      boxes: number;
      sessions: Array<{ orderDayId: string; mealSlot: string; quantity: number; note: string | null }>;
    };
    const foundSession = recapBody.sessions.find((s) => s.orderDayId === dayId);
    expect(foundSession).toBeDefined();
    expect(foundSession?.quantity).toBe(2);
    expect(foundSession?.note).toContain('Tanpa sambal');

    const startCook = await apiRequest(app, 'POST', `/api/v1/chef/days/${dayId}/start`, { token: tokens.chef });
    expect(startCook.status).toBe(200);
    expect((startCook.body as { status: string }).status).toBe('IN_PRODUCTION');

    const readyCook = await apiRequest(app, 'POST', `/api/v1/chef/days/${dayId}/ready`, { token: tokens.chef });
    expect(readyCook.status).toBe(200);
    expect((readyCook.body as { status: string }).status).toBe('READY');

    // 6. Admin generate penugasan kurir untuk Selasa LUNCH
    const genRes = await apiRequest(app, 'POST', '/api/v1/admin/assignments/generate', {
      token: tokens.admin,
      body: { date: TUESDAY_DATE, slot: 'LUNCH' },
    });
    expect(genRes.status).toBe(200);
    const genBody = genRes.body as { assignments: Array<{ id: string; courierId: string; orderDayId: string }> };
    const ourAssign = genBody.assignments.find((a) => a.orderDayId === dayId);
    expect(ourAssign).toBeDefined();

    // Pastikan kurir yang login (courierId) menerima tugas (bisa jadi seed courier lain ada di DB, reassign jika perlu)
    if (ourAssign && ourAssign.courierId !== courierId) {
      const reassign = await apiRequest(app, 'PATCH', `/api/v1/admin/assignments/${ourAssign.id}`, {
        token: tokens.admin,
        body: { courierId },
      });
      expect(reassign.status).toBe(200);
    }

    // 7. Kurir cek daftar pengantaran (sebelum trip -> customerPhone harus null/tersembunyi)
    await setTimeAndRelogin('2027-07-06T10:30:00+07:00');
    const delivBefore = await apiRequest(app, 'GET', `/api/v1/courier/deliveries?date=${TUESDAY_DATE}`, {
      token: tokens.courier,
    });
    expect(delivBefore.status).toBe(200);
    const delivBeforeBody = delivBefore.body as {
      sessions: Array<{ slot: string; items: Array<{ orderDayId: string; customerPhone: string | null }> }>;
    };
    const lunchBefore = delivBeforeBody.sessions.find((s) => s.slot === 'LUNCH');
    const stopInfoBefore = lunchBefore?.items.find((s) => s.orderDayId === dayId);
    expect(stopInfoBefore).toBeDefined();
    expect(stopInfoBefore?.customerPhone).toBeNull();

    // 8. Kurir Mulai Trip -> dapat 4 opsi rute A-D -> pilih rute B -> antar dengan foto -> selesai
    const startTrip = await apiRequest(app, 'POST', '/api/v1/courier/trips', {
      token: tokens.courier,
      body: { date: TUESDAY_DATE, slot: 'LUNCH' },
    });
    expect(startTrip.status).toBe(201);
    const tripResBody = startTrip.body as {
      trip: { id: string; status: string };
      stops: Array<{ id: string; orderDayId: string }>;
      routes: Array<{ option: string }>;
    };
    const trip = tripResBody.trip;
    expect(trip.status).toBe('SCHEDULED');
    expect(tripResBody.routes).toHaveLength(4);
    const stopId = tripResBody.stops.find((s) => s.orderDayId === dayId)!.id;

    // Setelah trip SCHEDULED -> customerPhone tampil
    const delivActive = await apiRequest(app, 'GET', `/api/v1/courier/deliveries?date=${TUESDAY_DATE}`, {
      token: tokens.courier,
    });
    expect(delivActive.status).toBe(200);
    const delivActiveBody = delivActive.body as {
      sessions: Array<{ slot: string; items: Array<{ orderDayId: string; customerPhone: string | null }> }>;
    };
    const stopInfoActive = delivActiveBody.sessions
      .find((s) => s.slot === 'LUNCH')
      ?.items.find((s) => s.orderDayId === dayId);
    expect(stopInfoActive?.customerPhone).toBe('081999888777');

    // Pilih rute B
    const selectRes = await apiRequest(app, 'POST', `/api/v1/courier/trips/${trip.id}/select-route`, {
      token: tokens.courier,
      body: { option: 'B' },
    });
    expect(selectRes.status).toBe(200);
    expect((selectRes.body as { trip: { status: string } }).trip.status).toBe('IN_PROGRESS');

    // Tandai stop DELIVERED dengan foto JPEG valid
    const form = new FormData();
    form.append('status', 'DELIVERED');
    form.append('photo', makeValidJpegFile('bukti.jpg'));
    const patchStop = await apiRequest(app, 'PATCH', `/api/v1/courier/stops/${stopId}`, {
      token: tokens.courier,
      body: form,
    });
    expect(patchStop.status).toBe(200);
    expect((patchStop.body as { status: string }).status).toBe('DELIVERED');

    // Catat file bukti untuk cleanup
    const stopRow = await db.tripStop.findUnique({ where: { id: stopId }, select: { proofPhotoPath: true } });
    if (stopRow?.proofPhotoPath) proofFilesToDelete.push(stopRow.proofPhotoPath);

    // Unduh bukti foto oleh kurir pemilik
    const proofRes = await apiRequest(app, 'GET', `/api/v1/courier/stops/${stopId}/proof`, {
      token: tokens.courier,
    });
    expect(proofRes.status).toBe(200);

    // Selesaikan trip
    const compRes = await apiRequest(app, 'POST', `/api/v1/courier/trips/${trip.id}/complete`, {
      token: tokens.courier,
    });
    expect(compRes.status).toBe(200);
    expect((compRes.body as { trip: { status: string } }).trip.status).toBe('COMPLETED');

    // 9. Verifikasi di sisi User & Admin
    const userOrder = await apiRequest(app, 'GET', `/api/v1/orders/${order.id}`, { token: tokens.user });
    expect(userOrder.status).toBe(200);
    expect((userOrder.body as { orderDays: Array<{ status: string }> }).orderDays[0]!.status).toBe('DELIVERED');

    const adminOverview = await apiRequest(app, 'GET', '/api/v1/admin/overview', { token: tokens.admin });
    expect(adminOverview.status).toBe(200);
  });

  it('Alur 2 & 3: Pembatalan per sesi -> Exclude dari Chef Recap -> Admin Approve+Process (RFD) & Reject (kembali SCHEDULED)', async () => {
    await setTimeAndRelogin('2027-07-05T08:00:00+07:00');
    const orderRes = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: {
        weeklyPackageId: packageId,
        days: [
          { dayOfWeek: 3, mealSlot: 'LUNCH', quantity: 1 },
          { dayOfWeek: 3, mealSlot: 'DINNER', quantity: 2 },
        ],
      },
    });
    if (orderRes.status !== 201) {
      throw new Error(`Order failed: ${orderRes.status} ${JSON.stringify(orderRes.body)}`);
    }
    expect(orderRes.status).toBe(201);
    const order = orderRes.body as {
      id: string;
      totalAmount: number;
      orderDays: Array<{ id: string; mealSlot: string; dayPrice: number; quantity: number; deliveryFee: number }>;
    };
    const lunchDay = order.orderDays.find((d) => d.mealSlot === 'LUNCH')!;
    const dinnerDay = order.orderDays.find((d) => d.mealSlot === 'DINNER')!;

    // Bayar lunas
    const payRes = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/pay`, {
      token: tokens.user,
      body: { method: 'VA', bank: 'bca' },
    });
    expect(payRes.status).toBe(201);
    const payBody = payRes.body as { providerRef: string; amount: number };

    const whRes = await triggerMockWebhookPaid(app, {
      eventId: `${PREFIX}evt-flow2-${order.id}`,
      orderId: order.id,
      providerRef: payBody.providerRef,
      amount: payBody.amount,
    });
    expect(whRes.status).toBe(200);

    // User ajukan pembatalan sesi DINNER (masih sebelum cutoff)
    const cancelDinner = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/days/${dinnerDay.id}/cancel`, {
      token: tokens.user,
      body: { reason: 'Ada acara keluarga' },
    });
    expect(cancelDinner.status).toBe(201);
    const refundDinner = cancelDinner.body as { id: string; amount: number; status: string };
    expect(refundDinner.status).toBe('REQUESTED');
    expect(refundDinner.amount).toBe(dinnerDay.dayPrice * dinnerDay.quantity + dinnerDay.deliveryFee);

    // Chef rekap Rabu -> DINNER harus tidak muncul (CANCEL_PENDING), LUNCH tetap muncul
    const recap1 = await apiRequest(app, 'GET', `/api/v1/chef/recap?date=${WEDNESDAY_DATE}`, {
      token: tokens.chef,
    });
    expect(recap1.status).toBe(200);
    const sessions1 = (recap1.body as { sessions: Array<{ orderDayId: string }> }).sessions;
    expect(sessions1.some((s) => s.orderDayId === dinnerDay.id)).toBe(false);
    expect(sessions1.some((s) => s.orderDayId === lunchDay.id)).toBe(true);

    // Admin APPROVE lalu PROCESS manual refund DINNER -> terbit RFD/...
    const approveRes = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: refundDinner.id, action: 'APPROVE' },
    });
    expect(approveRes.status).toBe(200);
    expect((approveRes.body as { status: string }).status).toBe('APPROVED');

    const processRes = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: refundDinner.id, action: 'PROCESS', referenceNumber: 'BCA-TRF-998877' },
    });
    expect(processRes.status).toBe(200);
    const processed = processRes.body as { status: string; rfdNo: string | null };
    expect(processed.status).toBe('REFUNDED');
    expect(processed.rfdNo).toMatch(/^RFD\/\d{4}\/\d{2}\/\d{6}$/);

    // Sekarang User ajukan cancel LUNCH pada order baru -> CANCEL_PENDING -> Admin REJECT -> kembali ke recap!
    const order2Res = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: {
        weeklyPackageId: packageId,
        days: [{ dayOfWeek: 3, mealSlot: 'LUNCH', quantity: 1 }],
      },
    });
    expect(order2Res.status).toBe(201);
    const order2 = order2Res.body as { id: string; orderDays: Array<{ id: string }> };
    const lunchDay2Id = order2.orderDays[0]!.id;

    const pay2Res = await apiRequest(app, 'POST', `/api/v1/orders/${order2.id}/pay`, {
      token: tokens.user,
      body: { method: 'QRIS' },
    });
    expect(pay2Res.status).toBe(201);
    const pay2Body = pay2Res.body as { providerRef: string; amount: number };

    const wh2Res = await triggerMockWebhookPaid(app, {
      eventId: `${PREFIX}evt-flow3-${order2.id}`,
      orderId: order2.id,
      providerRef: pay2Body.providerRef,
      amount: pay2Body.amount,
    });
    expect(wh2Res.status).toBe(200);

    const cancelLunch = await apiRequest(app, 'POST', `/api/v1/orders/${order2.id}/days/${lunchDay2Id}/cancel`, {
      token: tokens.user,
      body: { reason: 'Ingin ganti menu' },
    });
    expect(cancelLunch.status).toBe(201);
    const refundLunch = cancelLunch.body as { id: string };

    const rejectRes = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: refundLunch.id, action: 'REJECT', rejectionReason: 'Bahan sudah disiapkan' },
    });
    expect(rejectRes.status).toBe(200);
    expect((rejectRes.body as { status: string }).status).toBe('REJECTED');

    const recap2 = await apiRequest(app, 'GET', `/api/v1/chef/recap?date=${WEDNESDAY_DATE}`, {
      token: tokens.chef,
    });
    expect(recap2.status).toBe(200);
    const sessions2 = (recap2.body as { sessions: Array<{ orderDayId: string }> }).sessions;
    expect(sessions2.some((s) => s.orderDayId === lunchDay2Id)).toBe(true);
  });

  it('Regresi FQA-02 & Catatan FQA-03: (1) Sesi ke-2 berhasil di-refund setelah PARTIALLY_REFUNDED hingga REFUNDED penuh, (2) FQA-03 Senin LUNCH menunggu keputusan bisnis', async () => {
    // 1. Buat order dengan 2 sesi, bayar, refund sesi pertama sampai REFUNDED (payment -> PARTIALLY_REFUNDED)
    await setTimeAndRelogin('2027-07-05T08:00:00+07:00');
    const orderRes = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: {
        weeklyPackageId: packageId,
        days: [
          { dayOfWeek: 3, mealSlot: 'LUNCH', quantity: 1 },
          { dayOfWeek: 3, mealSlot: 'DINNER', quantity: 1 },
        ],
      },
    });
    expect(orderRes.status).toBe(201);
    const order = orderRes.body as { id: string; orderDays: Array<{ id: string; mealSlot: string }> };
    const day1 = order.orderDays[0];
    const day2 = order.orderDays[1];
    if (!day1 || !day2) {
      throw new Error('OrderDays tidak lengkap');
    }

    const payRes = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/pay`, {
      token: tokens.user,
      body: { method: 'QRIS' },
    });
    const payBody = payRes.body as { providerRef: string; amount: number };
    await triggerMockWebhookPaid(app, {
      eventId: `${PREFIX}evt-bug1-${order.id}`,
      orderId: order.id,
      providerRef: payBody.providerRef,
      amount: payBody.amount,
    });

    const r1 = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/days/${day1.id}/cancel`, {
      token: tokens.user,
      body: { reason: 'Batal sesi 1' },
    });
    expect(r1.status).toBe(201);
    const r1Id = (r1.body as { id: string }).id;
    await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: r1Id, action: 'APPROVE' },
    });
    const p1 = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: r1Id, action: 'PROCESS', referenceNumber: 'REF-PARTIAL-1' },
    });
    expect(p1.status).toBe(200);
    expect((p1.body as { paymentStatus: string }).paymentStatus).toBe('PARTIALLY_REFUNDED');

    // Batalkan sesi ke-2 pada order yang sama saat payment.status === 'PARTIALLY_REFUNDED' -> 201
    const r2 = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/days/${day2.id}/cancel`, {
      token: tokens.user,
      body: { reason: 'Batal sesi 2' },
    });
    expect(r2.status).toBe(201);
    const r2Id = (r2.body as { id: string }).id;
    const app2 = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: r2Id, action: 'APPROVE' },
    });
    expect(app2.status).toBe(200);
    const p2 = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
      token: tokens.admin,
      body: { refundId: r2Id, action: 'PROCESS', referenceNumber: 'REF-PARTIAL-2' },
    });
    expect(p2.status).toBe(200);
    expect((p2.body as { paymentStatus: string }).paymentStatus).toBe('REFUNDED');

    // 2. Paket dengan weekStart = Senin 00:00 UTC (2027-07-05T00:00:00Z) & dayOfWeek 1 (LUNCH)
    const pkgMonRes = await apiRequest(app, 'POST', '/api/v1/admin/packages', {
      token: tokens.admin,
      body: {
        name: `${PREFIX}Paket Senin`,
        description: 'Uji hari Senin',
        price: 400000,
        weekStart: WEEK_START,
        weekEnd: WEEK_END,
        isPublished: true,
        packageDays: [
          {
            dayOfWeek: 1,
            mealSlot: 'LUNCH',
            menuName: 'Senin Siang',
            dailyQuota: 10,
            price: 40000,
            packageItems: [{ menuItemName: 'Nasi', itemPrice: 0 }],
          },
        ],
      },
    });
    expect(pkgMonRes.status).toBe(201);
    const pkgMonId = (pkgMonRes.body as { id: string }).id;

    // Sebelum weekStart (Minggu 10:00 WIB) -> 409 "Paket tidak berlaku untuk minggu ini"
    await setTimeAndRelogin('2027-07-04T10:00:00+07:00');
    const beforeWeek = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: { weeklyPackageId: pkgMonId, days: [{ dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1 }] },
    });
    expect(beforeWeek.status).toBe(409);

    // Saat weekStart (Senin 07:01 WIB) -> 409 karena sudah lewat cut-off 12 jam (Minggu 20:00 WIB)
    await setTimeAndRelogin('2027-07-05T07:01:00+07:00');
    const afterStart = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: { weeklyPackageId: pkgMonId, days: [{ dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1 }] },
    });
    expect(afterStart.status).toBe(409);

    // Cleanup paket Senin
    await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: pkgMonId } } });
    await db.packageDay.deleteMany({ where: { weeklyPackageId: pkgMonId } });
    await db.weeklyPackage.deleteMany({ where: { id: pkgMonId } });
  });
});
