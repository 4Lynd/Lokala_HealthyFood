import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  apiRequest,
  cleanupUsersByEmails,
  createUserWithRole,
  db,
  loginAs,
  setupTestEnv,
  type AppFetch,
} from './helpers';

const PREFIX = 'fqa-rbac-';
const EMAILS = {
  user: `${PREFIX}user@example.com`,
  user2: `${PREFIX}user2@example.com`,
  admin: `${PREFIX}admin@example.com`,
  chef: `${PREFIX}chef@example.com`,
  courier: `${PREFIX}courier@example.com`,
  courier2: `${PREFIX}courier2@example.com`,
};

let app: AppFetch;
const tokens: Record<'user' | 'user2' | 'admin' | 'chef' | 'courier' | 'courier2', string> = {
  user: '',
  user2: '',
  admin: '',
  chef: '',
  courier: '',
  courier2: '',
};
const ids: {
  singleMenuId?: string;
  packageId?: string;
  orderId?: string;
  orderDayId?: string;
  tripId?: string;
  stopId?: string;
} = {};

const FAKE_ID = '00000000-0000-4000-8000-000000000099';

describe('Functional QA: Matriks RBAC & Isolasi Kepemilikan (Fitur x Peran)', () => {
  beforeAll(async () => {
    setupTestEnv();
    const mod = await import('../../apps/api/src/index');
    app = mod.app;

    await cleanupUsersByEmails(Object.values(EMAILS));

    await createUserWithRole(EMAILS.user, 'USER', 'FQA User 1');
    await createUserWithRole(EMAILS.user2, 'USER', 'FQA User 2');
    await createUserWithRole(EMAILS.admin, 'ADMIN', 'FQA Admin');
    await createUserWithRole(EMAILS.chef, 'CHEF', 'FQA Chef');
    await createUserWithRole(EMAILS.courier, 'COURIER', 'FQA Courier 1');
    await createUserWithRole(EMAILS.courier2, 'COURIER', 'FQA Courier 2');

    tokens.user = await loginAs(app, EMAILS.user);
    tokens.user2 = await loginAs(app, EMAILS.user2);
    tokens.admin = await loginAs(app, EMAILS.admin);
    tokens.chef = await loginAs(app, EMAILS.chef);
    tokens.courier = await loginAs(app, EMAILS.courier);
    tokens.courier2 = await loginAs(app, EMAILS.courier2);

    const sm = await db.singleMenu.create({
      data: {
        name: `${PREFIX}Menu`,
        description: 'Menu uji RBAC',
        price: 30000,
        isPublished: true,
      },
    });
    ids.singleMenuId = sm.id;
  });

  afterAll(async () => {
    if (ids.packageId) {
      await db.packageItem.deleteMany({ where: { packageDay: { weeklyPackageId: ids.packageId } } });
      await db.packageDay.deleteMany({ where: { weeklyPackageId: ids.packageId } });
      await db.weeklyPackage.deleteMany({ where: { id: ids.packageId } });
    }
    if (ids.singleMenuId) {
      await db.singleMenu.deleteMany({ where: { id: ids.singleMenuId } });
    }
    await cleanupUsersByEmails(Object.values(EMAILS));
  });

  it('1. Endpoint publik: GET /health dan GET /openapi.json dapat diakses tanpa token', async () => {
    const h = await apiRequest(app, 'GET', '/health');
    expect(h.status).toBe(200);
    expect(h.body).toEqual({ ok: true });

    const o = await apiRequest(app, 'GET', '/openapi.json');
    expect(o.status).toBe(200);
    expect((o.body as { openapi?: string }).openapi).toBe('3.0.0');
  });

  it('2. Auth & Profil: GET /me (semua login), PATCH /me/profile (hanya USER), GET /admin-check (hanya ADMIN)', async () => {
    // ANON -> 401
    expect((await apiRequest(app, 'GET', '/api/v1/me')).status).toBe(401);
    expect((await apiRequest(app, 'PATCH', '/api/v1/me/profile', { body: { name: 'X' } })).status).toBe(401);
    expect((await apiRequest(app, 'GET', '/api/v1/admin-check')).status).toBe(401);

    // GET /me -> 200 untuk semua peran
    for (const role of ['user', 'admin', 'chef', 'courier'] as const) {
      const res = await apiRequest(app, 'GET', '/api/v1/me', { token: tokens[role] });
      expect(res.status).toBe(200);
    }

    // PATCH /me/profile -> hanya USER (403 untuk ADMIN, CHEF, COURIER)
    expect(
      (
        await apiRequest(app, 'PATCH', '/api/v1/me/profile', {
          token: tokens.user,
          body: { name: 'FQA User 1 Updated', birthDate: '1995-05-10', gender: 'MALE', phone: '081234567890' },
        })
      ).status,
    ).toBe(200);
    for (const role of ['admin', 'chef', 'courier'] as const) {
      const res = await apiRequest(app, 'PATCH', '/api/v1/me/profile', {
        token: tokens[role],
        body: { name: 'Should Fail', birthDate: '1995-05-10', gender: 'MALE', phone: '081234567890' },
      });
      expect(res.status).toBe(403);
    }

    // GET /admin-check -> hanya ADMIN
    expect((await apiRequest(app, 'GET', '/api/v1/admin-check', { token: tokens.admin })).status).toBe(200);
    for (const role of ['user', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/admin-check', { token: tokens[role] })).status).toBe(403);
    }
  });

  it('3. Alamat: GET/PUT /me/address hanya USER (401 anon, 403 peran lain)', async () => {
    const addrPayload = {
      label: 'Rumah QA',
      street: 'Jl. Slamet Riyadi No. 10',
      city: 'Surakarta',
      postalCode: '57141',
      latitude: -7.5666,
      longitude: 110.8166,
    };

    expect((await apiRequest(app, 'GET', '/api/v1/me/address')).status).toBe(401);
    expect((await apiRequest(app, 'PUT', '/api/v1/me/address', { body: addrPayload })).status).toBe(401);

    expect((await apiRequest(app, 'PUT', '/api/v1/me/address', { token: tokens.user, body: addrPayload })).status).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/me/address', { token: tokens.user })).status).toBe(200);

    for (const role of ['admin', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/me/address', { token: tokens[role] })).status).toBe(403);
      expect(
        (await apiRequest(app, 'PUT', '/api/v1/me/address', { token: tokens[role], body: addrPayload })).status,
      ).toBe(403);
    }
  });

  it('4. Katalog Paket & Menu: GET publik terautentikasi vs Admin CRUD', async () => {
    expect((await apiRequest(app, 'GET', '/api/v1/packages')).status).toBe(401);
    expect((await apiRequest(app, 'GET', '/api/v1/menus')).status).toBe(401);

    for (const role of ['user', 'admin', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/packages', { token: tokens[role] })).status).toBe(200);
      expect((await apiRequest(app, 'GET', '/api/v1/menus', { token: tokens[role] })).status).toBe(200);
      expect(
        (await apiRequest(app, 'GET', `/api/v1/menus/${ids.singleMenuId}`, { token: tokens[role] })).status,
      ).toBe(200);
    }

    // Admin package & menu endpoints -> hanya ADMIN
    for (const role of ['user', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/admin/packages', { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/admin/packages', {
            token: tokens[role],
            body: {
              name: 'x',
              price: 100000,
              weekStart: '2027-05-03T00:00:00Z',
              weekEnd: '2027-05-08T23:59:59Z',
            },
          })
        ).status,
      ).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/admin/menus', { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/admin/menus', {
            token: tokens[role],
            body: { name: 'x', price: 25000 },
          })
        ).status,
      ).toBe(403);
    }

    expect((await apiRequest(app, 'GET', '/api/v1/admin/packages', { token: tokens.admin })).status).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/admin/menus', { token: tokens.admin })).status).toBe(200);
  });

  it('5. Pengaturan Sistem: /admin/settings* hanya ADMIN', async () => {
    expect((await apiRequest(app, 'GET', '/api/v1/admin/settings')).status).toBe(401);

    for (const role of ['user', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/admin/settings', { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'PATCH', '/api/v1/admin/settings', {
            token: tokens[role],
            body: { order_cutoff_hours: 12 },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/admin/settings/delivery-quote', {
            token: tokens[role],
            body: { latitude: -7.56, longitude: 110.82 },
          })
        ).status,
      ).toBe(403);
    }

    expect((await apiRequest(app, 'GET', '/api/v1/admin/settings', { token: tokens.admin })).status).toBe(200);
  });

  it('6. Pesanan, Pembayaran, Nota & Refund: USER pemilik vs peran lain & IDOR', async () => {
    // Buat pesanan milik user 1
    const orderRes = await apiRequest(app, 'POST', '/api/v1/orders', {
      token: tokens.user,
      body: {
        singleMenuId: ids.singleMenuId,
        orderDate: '2027-05-03',
        mealSlot: 'LUNCH',
        quantity: 1,
      },
    });
    expect(orderRes.status).toBe(201);
    const order = orderRes.body as { id: string; orderDays: Array<{ id: string }> };
    ids.orderId = order.id;
    ids.orderDayId = order.orderDays[0]!.id;

    // Role non-USER ditolak 403 di endpoint pesanan USER
    for (const role of ['admin', 'chef', 'courier'] as const) {
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/orders', {
            token: tokens[role],
            body: { singleMenuId: ids.singleMenuId, orderDate: '2027-05-03', mealSlot: 'LUNCH', quantity: 1 },
          })
        ).status,
      ).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/orders', { token: tokens[role] })).status).toBe(403);
      expect((await apiRequest(app, 'GET', `/api/v1/orders/${ids.orderId}`, { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'PUT', `/api/v1/orders/${ids.orderId}/days/${ids.orderDayId}/note`, {
            token: tokens[role],
            body: { note: 'test' },
          })
        ).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'POST', `/api/v1/orders/${ids.orderId}/pay`, { token: tokens[role], body: { method: 'QRIS' } })).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'POST', `/api/v1/orders/${ids.orderId}/cancel`, { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', `/api/v1/orders/${ids.orderId}/days/${ids.orderDayId}/cancel`, {
            token: tokens[role],
            body: { reason: 'test' },
          })
        ).status,
      ).toBe(403);
    }

    // IDOR User 2 ke order User 1 -> 404
    expect((await apiRequest(app, 'GET', `/api/v1/orders/${ids.orderId}`, { token: tokens.user2 })).status).toBe(404);
    expect(
      (
        await apiRequest(app, 'PUT', `/api/v1/orders/${ids.orderId}/days/${ids.orderDayId}/note`, {
          token: tokens.user2,
          body: { note: 'idor' },
        })
      ).status,
    ).toBe(404);
    expect((await apiRequest(app, 'GET', `/api/v1/orders/${ids.orderId}/invoice`, { token: tokens.user2 })).status).toBe(404);

    // Invoice GET untuk CHEF/COURIER ditolak 404 (guard kepemilikan non-ADMIN non-pemilik)
    expect((await apiRequest(app, 'GET', `/api/v1/orders/${ids.orderId}/invoice`, { token: tokens.chef })).status).toBe(404);
    expect((await apiRequest(app, 'GET', `/api/v1/orders/${ids.orderId}/invoice`, { token: tokens.courier })).status).toBe(404);

    // Admin refunds hanya ADMIN
    for (const role of ['user', 'chef', 'courier'] as const) {
      expect((await apiRequest(app, 'GET', '/api/v1/admin/refunds', { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'PATCH', '/api/v1/admin/refunds', {
            token: tokens[role],
            body: { refundId: FAKE_ID, action: 'APPROVE' },
          })
        ).status,
      ).toBe(403);
    }
    expect((await apiRequest(app, 'GET', '/api/v1/admin/refunds', { token: tokens.admin })).status).toBe(200);
  });

  it('7. Chef: /chef/recap dan /chef/days/:id/{start,ready} hanya CHEF', async () => {
    expect((await apiRequest(app, 'GET', '/api/v1/chef/recap?date=2027-05-03')).status).toBe(401);

    for (const role of ['user', 'admin', 'courier'] as const) {
      expect(
        (await apiRequest(app, 'GET', '/api/v1/chef/recap?date=2027-05-03', { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'POST', `/api/v1/chef/days/${FAKE_ID}/start`, { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'POST', `/api/v1/chef/days/${FAKE_ID}/ready`, { token: tokens[role] })).status,
      ).toBe(403);
    }

    expect((await apiRequest(app, 'GET', '/api/v1/chef/recap?date=2027-05-03', { token: tokens.chef })).status).toBe(200);
  });

  it('8. Penugasan & Dashboard Admin: /admin/assignments*, /admin/overview, /admin/orders, /admin/users*, /admin/audit-logs hanya ADMIN', async () => {
    for (const role of ['user', 'chef', 'courier'] as const) {
      expect(
        (await apiRequest(app, 'GET', '/api/v1/admin/assignments?date=2027-05-03', { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/admin/assignments/generate', {
            token: tokens[role],
            body: { date: '2027-05-03' },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'PATCH', `/api/v1/admin/assignments/${FAKE_ID}`, {
            token: tokens[role],
            body: { courierId: FAKE_ID },
          })
        ).status,
      ).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/admin/overview', { token: tokens[role] })).status).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/admin/orders', { token: tokens[role] })).status).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/admin/users', { token: tokens[role] })).status).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/admin/users', {
            token: tokens[role],
            body: { email: 'x@example.com', password: 'Password123!', role: 'USER' },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'PATCH', `/api/v1/admin/users/${FAKE_ID}`, {
            token: tokens[role],
            body: { isActive: false },
          })
        ).status,
      ).toBe(403);
      expect((await apiRequest(app, 'GET', '/api/v1/admin/audit-logs', { token: tokens[role] })).status).toBe(403);
    }

    expect(
      (await apiRequest(app, 'GET', '/api/v1/admin/assignments?date=2027-05-03', { token: tokens.admin })).status,
    ).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/admin/overview', { token: tokens.admin })).status).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/admin/orders', { token: tokens.admin })).status).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/admin/users', { token: tokens.admin })).status).toBe(200);
    expect((await apiRequest(app, 'GET', '/api/v1/admin/audit-logs', { token: tokens.admin })).status).toBe(200);
  });

  it('9. Kurir Trip & Stop: /courier/* hanya COURIER (401 anon, 403 peran lain)', async () => {
    expect((await apiRequest(app, 'GET', '/api/v1/courier/deliveries?date=2027-05-03')).status).toBe(401);

    for (const role of ['user', 'admin', 'chef'] as const) {
      expect(
        (await apiRequest(app, 'GET', '/api/v1/courier/deliveries?date=2027-05-03', { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', '/api/v1/courier/trips', {
            token: tokens[role],
            body: { date: '2027-05-03', slot: 'LUNCH' },
          })
        ).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'GET', `/api/v1/courier/trips/${FAKE_ID}/routes`, { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (
          await apiRequest(app, 'POST', `/api/v1/courier/trips/${FAKE_ID}/select-route`, {
            token: tokens[role],
            body: { option: 'A' },
          })
        ).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'POST', `/api/v1/courier/trips/${FAKE_ID}/complete`, { token: tokens[role] })).status,
      ).toBe(403);
      expect(
        (await apiRequest(app, 'GET', `/api/v1/courier/stops/${FAKE_ID}/proof`, { token: tokens[role] })).status,
      ).toBe(403);
    }

    expect(
      (await apiRequest(app, 'GET', '/api/v1/courier/deliveries?date=2027-05-03', { token: tokens.courier })).status,
    ).toBe(200);
  });
});
