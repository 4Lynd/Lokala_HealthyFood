import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  cleanupUsersByEmails,
  createUserWithRole,
  db,
  loginAs,
  setupTestEnv,
  triggerMockWebhookPaid,
  type AppFetch,
} from './helpers';

const PREFIX = 'fqa-neg-';
const EMAILS = {
  user: `${PREFIX}user@example.com`,
  userNoAddr: `${PREFIX}user-noaddr@example.com`,
  admin: `${PREFIX}admin@example.com`,
  chef: `${PREFIX}chef@example.com`,
  courier: `${PREFIX}courier@example.com`,
};

let app: AppFetch;
let userId = '';
let adminId = '';
let courierId = '';
let tokens = { user: '', userNoAddr: '', admin: '', chef: '', courier: '' };

const createdPackageIds: string[] = [];
const createdSingleMenuIds: string[] = [];
let savedDepotSetting: unknown = null;
let hadDepotSetting = false;
let savedMaxRadiusSetting: unknown = null;
let hadMaxRadiusSetting = false;

// Senin masa depan: 2027-06-07 (weekStart 2027-06-07T00:00:00Z .. 2027-06-12T23:59:59Z)
const WEEK_START = '2027-06-07T00:00:00Z';
const WEEK_END = '2027-06-12T23:59:59Z';
const MONDAY_DATE = '2027-06-07';

describe('Functional QA: Fitur per Peran & Kasus Negatif', () => {
  beforeAll(async () => {
    setupTestEnv();
    const mod = await import('../../apps/api/src/index');
    app = mod.app;

    await cleanupUsersByEmails(Object.values(EMAILS));

    const u = await createUserWithRole(EMAILS.user, 'USER', 'FQA Neg User');
    userId = u.id;
    await createUserWithRole(EMAILS.userNoAddr, 'USER', 'FQA Neg NoAddr');
    const a = await createUserWithRole(EMAILS.admin, 'ADMIN', 'FQA Neg Admin');
    adminId = a.id;
    await createUserWithRole(EMAILS.chef, 'CHEF', 'FQA Neg Chef');
    const c = await createUserWithRole(EMAILS.courier, 'COURIER', 'FQA Neg Courier');
    courierId = c.id;

    tokens = {
      user: await loginAs(app, EMAILS.user),
      userNoAddr: await loginAs(app, EMAILS.userNoAddr),
      admin: await loginAs(app, EMAILS.admin),
      chef: await loginAs(app, EMAILS.chef),
      courier: await loginAs(app, EMAILS.courier),
    };

    // Simpan setting depot & max_delivery_radius_km lama
    const depotRow = await db.setting.findUnique({ where: { key: 'depot' } });
    if (depotRow) {
      hadDepotSetting = true;
      savedDepotSetting = depotRow.value;
    }
    const maxRadRow = await db.setting.findUnique({ where: { key: 'max_delivery_radius_km' } });
    if (maxRadRow) {
      hadMaxRadiusSetting = true;
      savedMaxRadiusSetting = maxRadRow.value;
    }

    // Pastikan depot Solo terpasang dan radius cukup
    await apiRequest(app, 'PATCH', '/api/v1/admin/settings', {
      token: tokens.admin,
      body: {
        depot: {
          name: 'Dapur QA Solo',
          address: 'Jl. Slamet Riyadi, Surakarta',
          latitude: -7.5666,
          longitude: 110.8166,
        },
        max_delivery_radius_km: 25,
      },
    });

    // Set alamat user utama di Solo (dekat depot)
    const addrRes = await apiRequest(app, 'PUT', '/api/v1/me/address', {
      token: tokens.user,
      body: {
        label: 'Rumah Neg',
        street: 'Jl. Veteran No. 1',
        city: 'Surakarta',
        postalCode: '57155',
        latitude: -7.5700,
        longitude: 110.8200,
      },
    });
    expect(addrRes.status).toBe(200);
  });

  afterAll(async () => {
    vi.useRealTimers();
    if (hadDepotSetting) {
      await db.setting.update({ where: { key: 'depot' }, data: { value: savedDepotSetting as object } });
    }
    if (hadMaxRadiusSetting) {
      await db.setting.update({
        where: { key: 'max_delivery_radius_km' },
        data: { value: savedMaxRadiusSetting as object },
      });
    }
    for (const pkgId of createdPackageIds) {
      await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: pkgId } } });
      await db.packageDay.deleteMany({ where: { weeklyPackageId: pkgId } });
      await db.weeklyPackage.deleteMany({ where: { id: pkgId } });
    }
    if (createdSingleMenuIds.length > 0) {
      await db.singleMenu.deleteMany({ where: { id: { in: createdSingleMenuIds } } });
    }
    await cleanupUsersByEmails(Object.values(EMAILS));
  });

  describe('Peran USER: Autentikasi, Pesanan, Catatan, Pembatalan, Pembayaran & Refund', () => {
    let publishedMenuId = '';
    let unpublishedMenuId = '';
    let publishedPkgId = '';

    beforeAll(async () => {
      const m1 = await db.singleMenu.create({
        data: { name: `${PREFIX}Published Menu`, description: 'Enak', price: 25000, isPublished: true },
      });
      publishedMenuId = m1.id;
      createdSingleMenuIds.push(m1.id);

      const m2 = await db.singleMenu.create({
        data: { name: `${PREFIX}Draft Menu`, description: 'Draft', price: 25000, isPublished: false },
      });
      unpublishedMenuId = m2.id;
      createdSingleMenuIds.push(m2.id);

      const pkgRes = await apiRequest(app, 'POST', '/api/v1/admin/packages', {
        token: tokens.admin,
        body: {
          name: `${PREFIX}Paket Mingguan`,
          description: 'Paket uji negatif',
          price: 480000,
          weekStart: WEEK_START,
          weekEnd: WEEK_END,
          packageDays: [
            {
              dayOfWeek: 1,
              mealSlot: 'LUNCH',
              menuName: 'Menu Senin LUNCH',
              dailyQuota: 10,
              price: 40000,
              packageItems: [{ menuItemName: 'Nasi & Ayam', itemPrice: 0 }],
            },
            {
              dayOfWeek: 1,
              mealSlot: 'DINNER',
              menuName: 'Menu Senin DINNER',
              dailyQuota: 10,
              price: 50000,
              packageItems: [{ menuItemName: 'Nasi & Ikan', itemPrice: 0 }],
            },
          ],
        },
      });
      expect(pkgRes.status).toBe(201);
      publishedPkgId = (pkgRes.body as { id: string }).id;
      createdPackageIds.push(publishedPkgId);

      const pubRes = await apiRequest(app, 'PATCH', `/api/v1/admin/packages/${publishedPkgId}/publish`, {
        token: tokens.admin,
      });
      expect(pubRes.status).toBe(200);
    });

    it('Registrasi duplikat -> 409, login password salah -> 401', async () => {
      const dup = await apiRequest(app, 'POST', '/api/v1/register', {
        body: { email: EMAILS.user, password: 'Password123!' },
      });
      expect(dup.status).toBe(409);

      const badLogin = await apiRequest(app, 'POST', '/api/v1/login', {
        body: { email: EMAILS.user, password: 'WrongPassword!' },
      });
      expect(badLogin.status).toBe(401);
    });

    it('Pesan tanpa alamat -> 409 CONFLICT', async () => {
      const res = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.userNoAddr,
        body: { singleMenuId: publishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(res.status).toBe(409);
    });

    it('Pesan hari Minggu, sesi duplikat, quantity > 20, dan menu belum publish ditolak', async () => {
      // Minggu (2027-06-13)
      const sunRes = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: publishedMenuId, orderDate: '2027-06-13', mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(sunRes.status).toBe(400);

      // Paket mingguan: hari 7 -> 400
      const pkgSun = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: {
          weeklyPackageId: publishedPkgId,
          days: [{ dayOfWeek: 7, mealSlot: 'LUNCH', quantity: 1 }],
        },
      });
      expect(pkgSun.status).toBe(400);

      // Sesi duplikat di hari sama -> 400
      const dupSlot = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: {
          weeklyPackageId: publishedPkgId,
          days: [
            { dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1 },
            { dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 2 },
          ],
        },
      });
      expect(dupSlot.status).toBe(400);

      // Quantity > 20 -> 400
      const maxQty = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: publishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 21 },
      });
      expect(maxQty.status).toBe(400);

      // Menu belum publish -> 403
      const draftRes = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: unpublishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(draftRes.status).toBe(403);
    });

    it('Pesan di luar max_delivery_radius_km -> 409 CONFLICT', async () => {
      // Set max_delivery_radius_km = 1 km, lalu pesan dari alamat userNoAddr yang jauh (Jakarta)
      await apiRequest(app, 'PUT', '/api/v1/me/address', {
        token: tokens.userNoAddr,
        body: {
          label: 'Rumah Jauh',
          street: 'Jl. Thamrin No. 1',
          city: 'Jakarta Pusat',
          postalCode: '10310',
          latitude: -6.2088,
          longitude: 106.8456,
        },
      });

      const res = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.userNoAddr,
        body: { singleMenuId: publishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(res.status).toBe(409);
    });

    it('Catatan chef > 200 karakter -> 400 VALIDATION_ERROR', async () => {
      const oRes = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: publishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(oRes.status).toBe(201);
      const order = oRes.body as { id: string; orderDays: Array<{ id: string }> };
      const dayId = order.orderDays[0]!.id;

      const longNote = 'a'.repeat(201);
      const noteRes = await apiRequest(app, 'PUT', `/api/v1/orders/${order.id}/days/${dayId}/note`, {
        token: tokens.user,
        body: { note: longNote },
      });
      expect(noteRes.status).toBe(400);

      // Batalkan order unpaid sukses
      const cancelRes = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/cancel`, {
        token: tokens.user,
      });
      expect(cancelRes.status).toBe(200);
      expect((cancelRes.body as { status: string }).status).toBe('CANCELLED');
    });

    it('Tidak bisa cancel order yang sudah PAID atau ajukan refund untuk order belum PAID', async () => {
      const oRes = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: publishedMenuId, orderDate: MONDAY_DATE, mealSlot: 'LUNCH', quantity: 1 },
      });
      expect(oRes.status).toBe(201);
      const order = oRes.body as { id: string; totalAmount: number; orderDays: Array<{ id: string }> };
      const dayId = order.orderDays[0]!.id;

      // Belum PAID -> tidak bisa ajukan refund per hari (409)
      const earlyRefund = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/days/${dayId}/cancel`, {
        token: tokens.user,
        body: { reason: 'Belum bayar' },
      });
      expect(earlyRefund.status).toBe(409);

      // Bayar & webhook PAID
      const payRes = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/pay`, {
        token: tokens.user,
        body: { method: 'VA', bank: 'bca' },
      });
      expect(payRes.status).toBe(201);
      const payBody = payRes.body as { providerRef: string; amount: number };

      const whRes = await triggerMockWebhookPaid(app, {
        eventId: `${PREFIX}evt-paid-${order.id}`,
        orderId: order.id,
        providerRef: payBody.providerRef,
        amount: payBody.amount,
      });
      expect(whRes.status).toBe(200);

      // Sudah PAID -> POST /orders/:id/cancel ditolak 409
      const cancelPaid = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/cancel`, {
        token: tokens.user,
      });
      expect(cancelPaid.status).toBe(409);

      // Sudah PAID -> POST /orders/:id/pay lagi ditolak 409
      const repay = await apiRequest(app, 'POST', `/api/v1/orders/${order.id}/pay`, {
        token: tokens.user,
        body: { method: 'QRIS' },
      });
      expect(repay.status).toBe(409);
    });
  });

  describe('Peran ADMIN: Pengaturan, Manajemen User, Penugasan & Refund', () => {
    it('PATCH /admin/settings menolak jadwal sesi tidak valid (chefEnd > courierStart) -> 400', async () => {
      const badSettings = await apiRequest(app, 'PATCH', '/api/v1/admin/settings', {
        token: tokens.admin,
        body: {
          meal_slot_windows: {
            LUNCH: { chefStart: '08:00', chefEnd: '11:00', courierStart: '10:00', courierEnd: '12:00' },
            DINNER: { chefStart: '13:00', chefEnd: '15:00', courierStart: '15:00', courierEnd: '18:00' },
          },
        },
      });
      expect(badSettings.status).toBe(400);
    });

    it('POST /admin/settings/delivery-quote menghitung jarak lurus dan ongkir', async () => {
      const qRes = await apiRequest(app, 'POST', '/api/v1/admin/settings/delivery-quote', {
        token: tokens.admin,
        body: { latitude: -7.57, longitude: 110.82 },
      });
      expect(qRes.status).toBe(200);
      const qBody = qRes.body as { distanceKm: number; deliveryFee: number };
      expect(typeof qBody.distanceKm).toBe('number');
      expect(qBody.deliveryFee).toBeGreaterThanOrEqual(0);
    });

    it('Admin tidak boleh menonaktifkan atau menurunkan peran dirinya sendiri -> 400/409', async () => {
      const selfDisable = await apiRequest(app, 'PATCH', `/api/v1/admin/users/${adminId}`, {
        token: tokens.admin,
        body: { isActive: false },
      });
      expect([400, 403, 409]).toContain(selfDisable.status);

      const selfDemote = await apiRequest(app, 'PATCH', `/api/v1/admin/users/${adminId}`, {
        token: tokens.admin,
        body: { role: 'USER' },
      });
      expect([400, 403, 409]).toContain(selfDemote.status);
    });

    it('PATCH /admin/refunds memvalidasi REJECT/PROCESS di Zod (400 sebelum DB), refundId tidak ada -> 404, dan action invalid -> 400', async () => {
      const missingRejectReason = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
        token: tokens.admin,
        body: { refundId: '00000000-0000-4000-8000-000000000001', action: 'REJECT' },
      });
      expect(missingRejectReason.status).toBe(400);

      const missingRefNumber = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
        token: tokens.admin,
        body: { refundId: '00000000-0000-4000-8000-000000000001', action: 'PROCESS' },
      });
      expect(missingRefNumber.status).toBe(400);

      const notFound = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
        token: tokens.admin,
        body: {
          refundId: '00000000-0000-4000-8000-000000000001',
          action: 'REJECT',
          rejectionReason: 'Alasan valid tetapi ID tidak ada',
        },
      });
      expect(notFound.status).toBe(404);

      const badAction = await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
        token: tokens.admin,
        body: { refundId: '00000000-0000-4000-8000-000000000001', action: 'INVALID_ACTION' },
      });
      expect(badAction.status).toBe(400);
    });
  });

  describe('Peran CHEF & COURIER: Validasi Status & Jendela Waktu', () => {
    it('CHEF: start pada order belum PAID -> 403, id tidak ada -> 404', async () => {
      const sm = await db.singleMenu.create({
        data: { name: `${PREFIX}ChefMenu`, description: 'Chef', price: 20000, isPublished: true },
      });
      createdSingleMenuIds.push(sm.id);

      const oRes = await apiRequest(app, 'POST', '/api/v1/orders', {
        token: tokens.user,
        body: { singleMenuId: sm.id, orderDate: MONDAY_DATE, mealSlot: 'DINNER', quantity: 1 },
      });
      expect(oRes.status).toBe(201);
      const dayId = (oRes.body as { orderDays: Array<{ id: string }> }).orderDays[0]!.id;

      const unpaidStart = await apiRequest(app, 'POST', `/api/v1/chef/days/${dayId}/start`, {
        token: tokens.chef,
      });
      expect(unpaidStart.status).toBe(403);

      const notFoundStart = await apiRequest(
        app,
        'POST',
        '/api/v1/chef/days/00000000-0000-4000-8000-000000000001/start',
        { token: tokens.chef },
      );
      expect(notFoundStart.status).toBe(404);
    });

    it('COURIER: Mulai Trip di luar jendela waktu sesi -> 409 CONFLICT', async () => {
      // Simulasikan jam 07:00 WIB (sebelum jendela LUNCH 10:00-12:00)
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-06-07T07:00:00+07:00'));
      const freshCourierToken = await loginAs(app, EMAILS.courier);

      const tripRes = await apiRequest(app, 'POST', '/api/v1/courier/trips', {
        token: freshCourierToken,
        body: { date: MONDAY_DATE, slot: 'LUNCH' },
      });
      expect(tripRes.status).toBe(409);

      vi.useRealTimers();
    });

    it('COURIER: Mulai Trip di dalam jendela waktu tanpa tugas READY -> 409 CONFLICT', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-06-07T10:30:00+07:00'));
      const freshCourierToken = await loginAs(app, EMAILS.courier);

      const tripRes = await apiRequest(app, 'POST', '/api/v1/courier/trips', {
        token: freshCourierToken,
        body: { date: MONDAY_DATE, slot: 'LUNCH' },
      });
      expect(tripRes.status).toBe(409);

      vi.useRealTimers();
    });
  });

  // Referensi userId & courierId agar linter tidak komplain unused
  it('Verifikasi ID user dan kurir QA valid', () => {
    expect(userId).toBeTruthy();
    expect(courierId).toBeTruthy();
  });
});
