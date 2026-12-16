import { createHmac } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaClient } from '@lokala/db';
import {
  AdminAuditLogItemSchema,
  AdminOrderItemSchema,
  AdminPaymentConfirmResponseSchema,
  AdminPaymentRejectResponseSchema,
  PAYMENT_BANK_ACCOUNT_KEY,
  PAYMENT_QRIS_IMAGE_KEY,
  PaymentInstructionResponseSchema,
  PaymentProofUploadResponseSchema,
  PaymentQrisSettingResponseSchema,
  PayResponseSchema,
  PROOF_PHOTO_MAX_BYTES,
} from '@lokala/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { hashPassword } from '../../lib/auth';
import {
  deletePaymentProofFile,
  deletePaymentQrisFile,
} from '../../lib/payment-proof-storage';
import {
  expireOverduePayments,
  expireUnpaidOrders,
  reconcilePendingPayments,
  StoredQrisSettingValueSchema,
} from '../../lib/payment-service';
import { OrderDetailResponseSchema } from '../orders/orders.route';
import { InvoiceDetailResponseSchema } from './invoice.route';

const db = new PrismaClient();
let app: { fetch: (request: Request) => Response | Promise<Response> };

const PREFIX = 'manual-pay-test-';
const USER_A_EMAIL = `${PREFIX}user-a@example.com`;
const USER_B_EMAIL = `${PREFIX}user-b@example.com`;
const ADMIN_EMAIL = `${PREFIX}admin@example.com`;
const CHEF_EMAIL = `${PREFIX}chef@example.com`;
const COURIER_EMAIL = `${PREFIX}courier@example.com`;
const TEST_PASSWORD = 'TestPassword123!';
const TEST_BANK_ACCOUNT_NO = '990011223344';

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

const LoginTokenSchema = z.object({ accessToken: z.string() });
const CreatedOrderIdSchema = z.object({ id: z.string(), totalAmount: z.number().int() });
const ErrorCodeSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

interface SettingBackup {
  key: string;
  existed: boolean;
  value: unknown;
}

const createdOrderIds: string[] = [];
const uploadedQrisFiles: string[] = [];
const settingBackups: SettingBackup[] = [];

let previousPaymentProvider: string | undefined;
let userAToken = '';
let userBToken = '';
let adminToken = '';
let chefToken = '';
let courierToken = '';
let singleMenuId = '';

function futureMondayDate(): string {
  const now = new Date();
  const daysUntilNextMonday = ((8 - now.getUTCDay()) % 7) || 7;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilNextMonday + 7),
  );
  return monday.toISOString().slice(0, 10);
}

async function jsonReq(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  const rawBody =
    options.body === undefined
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body);

  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: rawBody,
    }),
  );
  const ct = res.headers.get('content-type') ?? '';
  const body: unknown = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body, headers: res.headers };
}

async function multipartReq(
  method: string,
  path: string,
  form: FormData,
  options: { token?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const headers: Record<string, string> = {
    'x-rate-limit-key': `manual-mp-${Date.now()}-${Math.random()}`,
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };
  const res = await app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: form,
    }),
  );
  const ct = res.headers.get('content-type') ?? '';
  const body: unknown = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body, headers: res.headers };
}

async function binaryReq(
  path: string,
  token?: string,
): Promise<{ status: number; contentType: string; bytes: Uint8Array; json: unknown }> {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await app.fetch(new Request(`http://localhost${path}`, { method: 'GET', headers }));
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json: unknown = await res.json();
    return { status: res.status, contentType, bytes: new Uint8Array(), json };
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, contentType, bytes: buf, json: null };
}

async function backupSetting(key: string): Promise<void> {
  const row = await db.setting.findUnique({ where: { key } });
  settingBackups.push({
    key,
    existed: Boolean(row),
    value: row ? row.value : null,
  });
}

async function restoreSettings(): Promise<void> {
  for (const b of [...settingBackups].reverse()) {
    if (b.existed) {
      await db.setting.upsert({
        where: { key: b.key },
        create: { key: b.key, value: b.value ?? {} },
        update: { value: b.value ?? {} },
      });
    } else {
      await db.setting.deleteMany({ where: { key: b.key } });
    }
  }
}

async function createTestOrder(token: string, orderDate = futureMondayDate()) {
  const res = await jsonReq('POST', '/api/v1/orders', {
    token,
    body: {
      singleMenuId,
      orderDate,
      mealSlot: 'LUNCH',
      quantity: 1,
      note: 'Catatan uji pembayaran manual',
    },
  });
  expect(res.status).toBe(201);
  const parsed = CreatedOrderIdSchema.parse(res.body);
  createdOrderIds.push(parsed.id);
  return parsed;
}

async function cleanupAll(): Promise<void> {
  if (createdOrderIds.length > 0) {
    const proofs = await db.paymentProof.findMany({
      where: { payment: { orderId: { in: createdOrderIds } } },
      select: { filePath: true },
    });
    for (const p of proofs) {
      await deletePaymentProofFile(p.filePath);
    }

    const invoices = await db.invoice.findMany({
      where: { orderId: { in: createdOrderIds } },
      select: { id: true },
    });
    for (const inv of invoices) {
      await unlink(join(process.cwd(), 'storage', 'invoices', `${inv.id}.pdf`)).catch(
        () => undefined,
      );
    }

    const payments = await db.payment.findMany({
      where: { orderId: { in: createdOrderIds } },
      select: { id: true },
    });
    const payIds = payments.map((p) => p.id);

    await db.statusLog.deleteMany({
      where: { entityId: { in: [...createdOrderIds, ...payIds] } },
    });
    await db.auditLog.deleteMany({
      where: { entityId: { in: [...createdOrderIds, ...payIds] } },
    });
    await db.paymentProof.deleteMany({
      where: { payment: { orderId: { in: createdOrderIds } } },
    });
    await db.invoice.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.orderDay.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await db.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  }

  for (const qrisFile of uploadedQrisFiles) {
    await deletePaymentQrisFile(qrisFile);
  }
  const currentQrisRow = await db.setting.findUnique({ where: { key: PAYMENT_QRIS_IMAGE_KEY } });
  const parsedCurrentQris = StoredQrisSettingValueSchema.safeParse(currentQrisRow?.value);
  if (parsedCurrentQris.success) {
    await deletePaymentQrisFile(parsedCurrentQris.data.fileName);
  }

  if (singleMenuId) {
    await db.singleMenu.deleteMany({ where: { id: singleMenuId } });
  }

  const emails = [USER_A_EMAIL, USER_B_EMAIL, ADMIN_EMAIL, CHEF_EMAIL, COURIER_EMAIL];
  await db.auditLog.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.address.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.refreshToken.deleteMany({ where: { user: { email: { in: emails } } } });
  await db.user.deleteMany({ where: { email: { in: emails } } });
}

describe('Manual Payment Flow (tanpa payment gateway)', () => {
  beforeAll(async () => {
    previousPaymentProvider = process.env.PAYMENT_PROVIDER;
    process.env.PAYMENT_PROVIDER = 'manual';
    process.env.JWT_ACCESS_SECRET = 'manual-pay-test-access-secret-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'manual-pay-test-refresh-secret-32-chars!!';
    process.env.INVOICE_SIGNED_URL_SECRET = 'manual-pay-test-invoice-secret-32-chars!!';
    process.env.PAYMENT_WEBHOOK_SECRET = 'manual-pay-test-webhook-secret';

    const mod = await import('../../index');
    app = mod.app;

    await backupSetting('depot');
    await backupSetting(PAYMENT_BANK_ACCOUNT_KEY);
    await backupSetting(PAYMENT_QRIS_IMAGE_KEY);

    await cleanupAll();
    await db.setting.deleteMany({
      where: { key: { in: [PAYMENT_BANK_ACCOUNT_KEY, PAYMENT_QRIS_IMAGE_KEY] } },
    });

    await db.setting.upsert({
      where: { key: 'depot' },
      create: {
        key: 'depot',
        value: {
          name: 'Dapur Uji Manual',
          address: 'Jl. Slamet Riyadi No. 1, Surakarta',
          latitude: -7.5666,
          longitude: 110.8282,
        },
      },
      update: {
        value: {
          name: 'Dapur Uji Manual',
          address: 'Jl. Slamet Riyadi No. 1, Surakarta',
          latitude: -7.5666,
          longitude: 110.8282,
        },
      },
    });

    const passwordHash = await hashPassword(TEST_PASSWORD);
    const userA = await db.user.create({
      data: { email: USER_A_EMAIL, passwordHash, role: 'USER', name: 'User A Manual' },
    });
    const userB = await db.user.create({
      data: { email: USER_B_EMAIL, passwordHash, role: 'USER', name: 'User B Manual' },
    });
    await db.user.create({
      data: { email: ADMIN_EMAIL, passwordHash, role: 'ADMIN', name: 'Admin Manual' },
    });
    await db.user.create({
      data: { email: CHEF_EMAIL, passwordHash, role: 'CHEF', name: 'Chef Manual' },
    });
    await db.user.create({
      data: { email: COURIER_EMAIL, passwordHash, role: 'COURIER', name: 'Courier Manual' },
    });

    await db.address.createMany({
      data: [
        {
          userId: userA.id,
          label: 'Rumah User A',
          street: 'Jl. Slamet Riyadi No. 10',
          city: 'Surakarta',
          postalCode: '57141',
          latitude: -7.5666,
          longitude: 110.8282,
          isDefault: true,
        },
        {
          userId: userB.id,
          label: 'Rumah User B',
          street: 'Jl. Ir. Sutami No. 20',
          city: 'Surakarta',
          postalCode: '57126',
          latitude: -7.5589,
          longitude: 110.8562,
          isDefault: true,
        },
      ],
    });

    const menu = await db.singleMenu.create({
      data: {
        name: `${PREFIX}Menu Sehat`,
        description: 'Menu uji pembayaran manual',
        price: 55000,
        isPublished: true,
      },
    });
    singleMenuId = menu.id;

    const loginRole = async (email: string) => {
      const res = await jsonReq('POST', '/api/v1/login', {
        body: { email, password: TEST_PASSWORD },
        headers: { 'x-rate-limit-key': `manual-login-${email}-${Date.now()}` },
      });
      expect(res.status).toBe(200);
      return LoginTokenSchema.parse(res.body).accessToken;
    };

    userAToken = await loginRole(USER_A_EMAIL);
    userBToken = await loginRole(USER_B_EMAIL);
    adminToken = await loginRole(ADMIN_EMAIL);
    chefToken = await loginRole(CHEF_EMAIL);
    courierToken = await loginRole(COURIER_EMAIL);
  });

  afterAll(async () => {
    await cleanupAll();
    await restoreSettings();
    if (previousPaymentProvider === undefined) {
      delete process.env.PAYMENT_PROVIDER;
    } else {
      process.env.PAYMENT_PROVIDER = previousPaymentProvider;
    }
    await db.$disconnect();
  });

  it('POST /api/v1/webhooks/payment mengembalikan 404 di mode manual', async () => {
    const rawPayload = JSON.stringify({
      event_id: 'evt-manual-404',
      event_type: 'payment.paid',
      order_id: 'some-order-id',
      amount: 55000,
      status: 'PAID',
    });
    const sig = createHmac('sha256', 'manual-pay-test-webhook-secret')
      .update(rawPayload)
      .digest('hex');

    const res = await jsonReq('POST', '/api/v1/webhooks/payment', {
      body: rawPayload,
      headers: { 'x-signature': sig },
    });
    expect(res.status).toBe(404);
    expect(ErrorCodeSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('menolak pembuatan pembayaran manual bila admin belum mengatur rekening/QRIS (409) dan menolak metode VA di mode manual (400)', async () => {
    const order = await createTestOrder(userAToken);

    const vaRes = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'VA', bank: 'bca' },
    });
    expect(vaRes.status).toBe(400);

    const qrisUnconfigured = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'QRIS' },
    });
    expect(qrisUnconfigured.status).toBe(409);

    const bankUnconfigured = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'BANK_TRANSFER' },
    });
    expect(bankUnconfigured.status).toBe(409);
  });

  it('pengaturan rekening bank & unggah QRIS DANA Bisnis: hanya ADMIN, validasi Zod & magic bytes, tidak bocorkan path, dan tidak pernah menulis nomor rekening asli ke log/audit log', async () => {
    // Non-ADMIN ditolak 403
    for (const token of [userAToken, chefToken, courierToken]) {
      const patchForbidden = await jsonReq('PATCH', '/api/v1/admin/settings', {
        token,
        body: {
          [PAYMENT_BANK_ACCOUNT_KEY]: {
            bankName: 'BCA',
            accountNumber: TEST_BANK_ACCOUNT_NO,
            accountHolderName: 'Lokala Sehat',
          },
        },
      });
      expect(patchForbidden.status).toBe(403);

      const qrisForm = new FormData();
      qrisForm.append('qris', new File([VALID_PNG_BYTES], 'qris.png', { type: 'image/png' }));
      const uploadForbidden = await multipartReq('POST', '/api/v1/admin/settings/qris', qrisForm, {
        token,
      });
      expect(uploadForbidden.status).toBe(403);

      const getQrisForbidden = await binaryReq('/api/v1/admin/settings/qris', token);
      expect(getQrisForbidden.status).toBe(403);
    }

    // Validasi Zod: nomor rekening berisi huruf atau terlalu pendek ditolak 400
    const badBankRes = await jsonReq('PATCH', '/api/v1/admin/settings', {
      token: adminToken,
      body: {
        [PAYMENT_BANK_ACCOUNT_KEY]: {
          bankName: 'BCA',
          accountNumber: '12AB',
          accountHolderName: 'Lokala',
        },
      },
    });
    expect(badBankRes.status).toBe(400);

    // Patch langsung ke payment_qris_image lewat JSON ditolak 400
    const directQrisPatch = await jsonReq('PATCH', '/api/v1/admin/settings', {
      token: adminToken,
      body: {
        [PAYMENT_QRIS_IMAGE_KEY]: { fileName: 'evil.png' },
      },
    });
    expect(directQrisPatch.status).toBe(400);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const saveBankRes = await jsonReq('PATCH', '/api/v1/admin/settings', {
        token: adminToken,
        body: {
          [PAYMENT_BANK_ACCOUNT_KEY]: {
            bankName: 'Bank BCA',
            accountNumber: TEST_BANK_ACCOUNT_NO,
            accountHolderName: 'PT Lokala Sehat Solo',
          },
        },
      });
      expect(saveBankRes.status).toBe(200);

      // Pastikan nomor rekening tidak pernah ditulis ke console log/warn/error
      const combinedConsole = [
        ...logSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errSpy.mock.calls,
      ]
        .map((args) => args.map(String).join(' '))
        .join('\n');
      expect(combinedConsole).not.toContain(TEST_BANK_ACCOUNT_NO);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }

    // Pastikan nomor rekening asli TIDAK tersimpan utuh di tabel audit_logs maupun GET /admin/audit-logs
    const auditRes = await jsonReq('GET', '/api/v1/admin/audit-logs?entityType=Setting&limit=10', {
      token: adminToken,
    });
    expect(auditRes.status).toBe(200);
    const serializedAudit = JSON.stringify(auditRes.body);
    expect(serializedAudit).not.toContain(TEST_BANK_ACCOUNT_NO);
    expect(serializedAudit).toContain('********3344');
    expect(z.array(AdminAuditLogItemSchema).safeParse(auditRes.body).success).toBe(true);

    const dbAuditRows = await db.auditLog.findMany({
      where: { entityType: 'Setting', action: 'SETTINGS_UPDATE' },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    expect(JSON.stringify(dbAuditRows)).not.toContain(TEST_BANK_ACCOUNT_NO);

    // Unggah QRIS dengan magic bytes salah ditolak 400
    const badQrisForm = new FormData();
    badQrisForm.append(
      'qris',
      new File([new TextEncoder().encode('%PDF-1.4 fake image')], 'qris.png', {
        type: 'image/png',
      }),
    );
    const badQrisRes = await multipartReq('POST', '/api/v1/admin/settings/qris', badQrisForm, {
      token: adminToken,
    });
    expect(badQrisRes.status).toBe(400);

    // Unggah QRIS valid (WebP)
    const validQrisForm = new FormData();
    validQrisForm.append('qris', new File([VALID_WEBP_BYTES], 'dana-qris.webp', { type: 'image/webp' }));
    const okQrisRes = await multipartReq('POST', '/api/v1/admin/settings/qris', validQrisForm, {
      token: adminToken,
    });
    expect(okQrisRes.status).toBe(200);
    const parsedQris = PaymentQrisSettingResponseSchema.parse(okQrisRes.body);
    expect(parsedQris.configured).toBe(true);
    expect(parsedQris.imageUrl).toBe('/api/v1/admin/settings/qris');
    expect(JSON.stringify(okQrisRes.body)).not.toContain('storage');

    const storedQrisSetting = await db.setting.findUnique({
      where: { key: PAYMENT_QRIS_IMAGE_KEY },
    });
    const storedQrisParsed = StoredQrisSettingValueSchema.parse(storedQrisSetting?.value);
    uploadedQrisFiles.push(storedQrisParsed.fileName);

    // GET /admin/settings tidak membocorkan nama file di disk
    const getSettingsRes = await jsonReq('GET', '/api/v1/admin/settings', { token: adminToken });
    expect(getSettingsRes.status).toBe(200);
    expect(JSON.stringify(getSettingsRes.body)).not.toContain(storedQrisParsed.fileName);

    // Admin dapat membaca file biner QRIS
    const adminQrisBin = await binaryReq('/api/v1/admin/settings/qris', adminToken);
    expect(adminQrisBin.status).toBe(200);
    expect(adminQrisBin.contentType).toBe('image/webp');
    expect(adminQrisBin.bytes.length).toBe(VALID_WEBP_BYTES.length);
  });

  it('instruksi bayar QRIS & Transfer Bank memuat nominal + kode unik 3 digit + batas waktu + data tujuan, serta kode unik paralel tidak bentrok', async () => {
    // Uji 12 pembuatan pembayaran paralel (campuran QRIS & BANK_TRANSFER) -> kode unik 3 digit tidak pernah bentrok
    const orders = await Promise.all(
      Array.from({ length: 12 }, () => createTestOrder(userAToken)),
    );

    const payResults = await Promise.all(
      orders.map((ord, idx) =>
        jsonReq('POST', `/api/v1/orders/${ord.id}/pay`, {
          token: userAToken,
          body: { method: idx % 2 === 0 ? 'QRIS' : 'BANK_TRANSFER' },
        }),
      ),
    );

    const uniqueCodes: number[] = [];
    for (const [idx, res] of payResults.entries()) {
      expect(res.status).toBe(201);
      const parsed = PayResponseSchema.parse(res.body);
      const ord = orders[idx];
      if (!ord) throw new Error('Order index hilang');

      expect(parsed.status).toBe('PENDING');
      expect(parsed.amount).toBe(ord.totalAmount);
      expect(parsed.uniqueCode).not.toBeNull();
      if (parsed.uniqueCode === null) throw new Error('uniqueCode tidak boleh null');
      expect(parsed.uniqueCode).toBeGreaterThanOrEqual(100);
      expect(parsed.uniqueCode).toBeLessThanOrEqual(999);
      expect(parsed.payableAmount).toBe(ord.totalAmount + parsed.uniqueCode);
      expect(new Date(parsed.expiredAt).getTime()).toBeGreaterThan(Date.now() + 110 * 60 * 1000);

      if (idx % 2 === 0) {
        expect(parsed.method).toBe('QRIS');
        expect(parsed.qrisImageUrl).toBe(`/api/v1/orders/${ord.id}/payment/qris`);
        expect(parsed.bankTransfer).toBeNull();
      } else {
        expect(parsed.method).toBe('BANK_TRANSFER');
        expect(parsed.bankTransfer).toEqual({
          bankName: 'Bank BCA',
          accountNumber: TEST_BANK_ACCOUNT_NO,
          accountHolderName: 'PT Lokala Sehat Solo',
        });
        expect(parsed.qrisImageUrl).toBeNull();
      }

      uniqueCodes.push(parsed.uniqueCode);
    }

    // Pastikan seluruh 12 kode unik aktif berbeda semua (0 bentrokan)
    expect(new Set(uniqueCodes).size).toBe(orders.length);

    // User pemilik order PENDING_PAYMENT dapat melihat gambar QRIS pesanan miliknya
    const firstQrisOrder = orders[0];
    if (!firstQrisOrder) throw new Error('firstQrisOrder hilang');
    const userQrisImg = await binaryReq(
      `/api/v1/orders/${firstQrisOrder.id}/payment/qris`,
      userAToken,
    );
    expect(userQrisImg.status).toBe(200);
    expect(userQrisImg.contentType).toBe('image/webp');
  });

  it('validasi unggah bukti: menolak tanpa bukti, file kosong, tipe salah (magic bytes), ukuran > 5 MB, rate limit 429, dan race unggah ganda bersamaan hanya satu sukses', async () => {
    const order = await createTestOrder(userAToken);
    const payRes = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'BANK_TRANSFER' },
    });
    expect(payRes.status).toBe(201);

    // Tanpa bukti, admin tidak bisa mengonfirmasi pembayaran PENDING (409)
    const prematureConfirm = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${order.id}/payment/confirm`,
      { token: adminToken },
    );
    expect(prematureConfirm.status).toBe(409);

    // 1) FormData kosong (tanpa field proof) -> 400
    const emptyForm = new FormData();
    const noFileRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      emptyForm,
      { token: userAToken },
    );
    expect(noFileRes.status).toBe(400);

    // 2) File 0 byte -> 400
    const zeroForm = new FormData();
    zeroForm.append('proof', new File([new Uint8Array(0)], 'empty.jpg', { type: 'image/jpeg' }));
    const zeroRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      zeroForm,
      { token: userAToken },
    );
    expect(zeroRes.status).toBe(400);

    // 3) Tipe salah (teks disamarkan sebagai image/jpeg) -> ditolak oleh deteksi magic bytes (400)
    const fakeJpgForm = new FormData();
    fakeJpgForm.append(
      'proof',
      new File([new TextEncoder().encode('Bukan file gambar asli')], 'bukti.jpg', {
        type: 'image/jpeg',
      }),
    );
    const fakeJpgRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      fakeJpgForm,
      { token: userAToken },
    );
    expect(fakeJpgRes.status).toBe(400);

    // 4) Terlalu besar (> 5 MB dengan header PNG valid) -> 400
    const oversizedBytes = new Uint8Array(PROOF_PHOTO_MAX_BYTES + 1);
    oversizedBytes.set(VALID_PNG_BYTES, 0);
    const bigForm = new FormData();
    bigForm.append('proof', new File([oversizedBytes], 'huge.png', { type: 'image/png' }));
    const bigRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      bigForm,
      { token: userAToken },
    );
    expect(bigRes.status).toBe(400);

    // 5) Pengiriman bukti ganda bersamaan -> conditional update memastikan hanya satu 200 dan satu 409
    const form1 = new FormData();
    form1.append('proof', new File([VALID_JPEG_BYTES], 'bukti1.jpg', { type: 'image/jpeg' }));
    const form2 = new FormData();
    form2.append('proof', new File([VALID_PNG_BYTES], 'bukti2.png', { type: 'image/png' }));

    const [up1, up2] = await Promise.all([
      multipartReq('POST', `/api/v1/orders/${order.id}/payment/proof`, form1, {
        token: userAToken,
      }),
      multipartReq('POST', `/api/v1/orders/${order.id}/payment/proof`, form2, {
        token: userAToken,
      }),
    ]);

    expect([up1.status, up2.status].sort((a, b) => a - b)).toEqual([200, 409]);
    const winner = up1.status === 200 ? up1 : up2;
    const parsedUpload = PaymentProofUploadResponseSchema.parse(winner.body);
    expect(parsedUpload.status).toBe('AWAITING_VERIFICATION');
    expect(parsedUpload.reviewStatus).toBe('PENDING_REVIEW');
    // Path file privat tidak pernah dikirim ke klien
    expect(JSON.stringify(winner.body)).not.toContain('storage');
    expect(JSON.stringify(winner.body)).not.toContain('.jpg');
    expect(JSON.stringify(winner.body)).not.toContain('.png');

    const proofCount = await db.paymentProof.count({
      where: { paymentId: parsedUpload.paymentId },
    });
    expect(proofCount).toBe(1);

    // 6) Rate limit unggah bukti: > 10 permintaan per menit pada kunci yang sama -> 429 RATE_LIMITED
    const rlKey = `proof-rl-${Date.now()}`;
    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const f = new FormData();
      f.append('proof', new File([VALID_PNG_BYTES], 'rl.png', { type: 'image/png' }));
      const r = await multipartReq('POST', `/api/v1/orders/${order.id}/payment/proof`, f, {
        token: userAToken,
        headers: { 'x-rate-limit-key': rlKey },
      });
      lastStatus = r.status;
    }
    expect(lastStatus).toBe(429);
    expect(
      ErrorCodeSchema.parse(
        (
          await multipartReq('POST', `/api/v1/orders/${order.id}/payment/proof`, new FormData(), {
            token: userAToken,
            headers: { 'x-rate-limit-key': rlKey },
          })
        ).body,
      ).error.code,
    ).toBe('RATE_LIMITED');
  });

  it('IDOR (404) & RBAC (401/403): user lain tidak dapat melihat instruksi bayar, QRIS order, mengunggah bukti, atau melihat bukti; non-ADMIN tidak dapat konfirmasi/tolak', async () => {
    const orderA = await createTestOrder(userAToken);
    const payRes = await jsonReq('POST', `/api/v1/orders/${orderA.id}/pay`, {
      token: userAToken,
      body: { method: 'QRIS' },
    });
    expect(payRes.status).toBe(201);

    // User B coba unggah bukti ke order User A -> 404
    const idorForm = new FormData();
    idorForm.append('proof', new File([VALID_PNG_BYTES], 'idor.png', { type: 'image/png' }));
    const idorUpload = await multipartReq(
      'POST',
      `/api/v1/orders/${orderA.id}/payment/proof`,
      idorForm,
      { token: userBToken },
    );
    expect(idorUpload.status).toBe(404);

    // User A unggah bukti asli
    const validForm = new FormData();
    validForm.append('proof', new File([VALID_PNG_BYTES], 'asli.png', { type: 'image/png' }));
    const okUpload = await multipartReq(
      'POST',
      `/api/v1/orders/${orderA.id}/payment/proof`,
      validForm,
      { token: userAToken },
    );
    expect(okUpload.status).toBe(200);

    // User B (IDOR) mencoba membaca instruksi bayar, QRIS order A, dan bukti order A -> semuanya 404
    const idorGetInst = await jsonReq('GET', `/api/v1/orders/${orderA.id}/payment`, {
      token: userBToken,
    });
    expect(idorGetInst.status).toBe(404);

    const idorGetQris = await binaryReq(`/api/v1/orders/${orderA.id}/payment/qris`, userBToken);
    expect(idorGetQris.status).toBe(404);

    const idorGetProof = await binaryReq(`/api/v1/orders/${orderA.id}/payment/proof`, userBToken);
    expect(idorGetProof.status).toBe(404);

    // Tanpa token -> 401
    expect((await jsonReq('GET', `/api/v1/orders/${orderA.id}/payment`)).status).toBe(401);
    expect((await binaryReq(`/api/v1/orders/${orderA.id}/payment/proof`)).status).toBe(401);
    expect(
      (await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/confirm`)).status,
    ).toBe(401);
    expect(
      (
        await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/reject`, {
          body: { reason: 'x' },
        })
      ).status,
    ).toBe(401);

    // CHEF & COURIER ditolak 403 di endpoint instruksi/bukti maupun admin confirm/reject
    for (const token of [chefToken, courierToken]) {
      expect(
        (await jsonReq('GET', `/api/v1/orders/${orderA.id}/payment`, { token })).status,
      ).toBe(403);
      expect(
        (await binaryReq(`/api/v1/orders/${orderA.id}/payment/proof`, token)).status,
      ).toBe(403);
      expect(
        (await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/confirm`, { token }))
          .status,
      ).toBe(403);
      expect(
        (
          await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/reject`, {
            token,
            body: { reason: 'tidak boleh' },
          })
        ).status,
      ).toBe(403);
    }

    // USER juga ditolak 403 saat mencoba konfirmasi atau menolak pembayaran sendiri
    expect(
      (
        await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/confirm`, {
          token: userAToken,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await jsonReq('POST', `/api/v1/admin/orders/${orderA.id}/payment/reject`, {
          token: userAToken,
          body: { reason: 'tolak sendiri' },
        })
      ).status,
    ).toBe(403);

    // Pemilik order (User A) dan ADMIN dapat melihat bukti pembayaran (200 image/png)
    const ownerProof = await binaryReq(`/api/v1/orders/${orderA.id}/payment/proof`, userAToken);
    expect(ownerProof.status).toBe(200);
    expect(ownerProof.contentType).toBe('image/png');

    const adminProof = await binaryReq(`/api/v1/orders/${orderA.id}/payment/proof`, adminToken);
    expect(adminProof.status).toBe(200);
    expect(adminProof.contentType).toBe('image/png');
  });

  it('pesanan AWAITING_VERIFICATION belum terlihat chef/kurir, tidak kedaluwarsa oleh job expire/reconcile, muncul di filter admin, dan konfirmasi ganda bersamaan hanya satu yang sukses', async () => {
    const orderDate = futureMondayDate();
    const order = await createTestOrder(userAToken, orderDate);

    const payRes = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'BANK_TRANSFER' },
    });
    expect(payRes.status).toBe(201);
    const createdPay = PayResponseSchema.parse(payRes.body);

    const proofForm = new FormData();
    proofForm.append('proof', new File([VALID_JPEG_BYTES], 'transfer.jpg', { type: 'image/jpeg' }));
    const uploadRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      proofForm,
      { token: userAToken },
    );
    expect(uploadRes.status).toBe(200);

    // 1) Order tetap PENDING_PAYMENT sehingga belum muncul di rekap Chef
    const chefBefore = await jsonReq('GET', `/api/v1/chef/recap?date=${orderDate}`, {
      token: chefToken,
    });
    expect(chefBefore.status).toBe(200);
    expect(JSON.stringify(chefBefore.body)).not.toContain('Catatan uji pembayaran manual');

    // 2) Simulasikan sudah lewat 4 jam sejak order dibuat & expiredAt lewat -> TIDAK boleh kedaluwarsa!
    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    await db.order.update({
      where: { id: order.id },
      data: { createdAt: fourHoursAgo },
    });
    await db.payment.update({
      where: { id: createdPay.paymentId },
      data: { expiredAt: oneHourAgo },
    });

    await expireOverduePayments();
    await expireUnpaidOrders(2);
    const reconcileRes = await reconcilePendingPayments();
    expect(reconcileRes).toEqual([]);

    const checkStillWaiting = await db.order.findUnique({
      where: { id: order.id },
      include: { payment: true, orderDays: true },
    });
    expect(checkStillWaiting?.status).toBe('PENDING_PAYMENT');
    expect(checkStillWaiting?.payment?.status).toBe('AWAITING_VERIFICATION');
    expect(checkStillWaiting?.orderDays[0]?.status).toBe('SCHEDULED');

    // 3) Admin filter GET /admin/orders?paymentStatus=AWAITING_VERIFICATION memuat order ini tanpa bocor filePath
    const adminListRes = await jsonReq(
      'GET',
      '/api/v1/admin/orders?paymentStatus=AWAITING_VERIFICATION',
      { token: adminToken },
    );
    expect(adminListRes.status).toBe(200);
    const adminOrders = z.array(AdminOrderItemSchema).parse(adminListRes.body);
    expect(
      adminOrders.every((item) => item.payment?.status === 'AWAITING_VERIFICATION'),
    ).toBe(true);
    const matchedAdminOrder = adminOrders.find((item) => item.id === order.id);
    expect(matchedAdminOrder).toBeDefined();
    expect(matchedAdminOrder?.payment?.hasProof).toBe(true);
    expect(JSON.stringify(matchedAdminOrder)).not.toContain('storage/payment-proofs');

    // 4) Konfirmasi ganda bersamaan oleh ADMIN -> hanya satu 200, satu 409 CONFLICT, hanya 1 nota terbit!
    const [conf1, conf2] = await Promise.all([
      jsonReq('POST', `/api/v1/admin/orders/${order.id}/payment/confirm`, { token: adminToken }),
      jsonReq('POST', `/api/v1/admin/orders/${order.id}/payment/confirm`, { token: adminToken }),
    ]);

    expect([conf1.status, conf2.status].sort((a, b) => a - b)).toEqual([200, 409]);
    const okConfirm = conf1.status === 200 ? conf1 : conf2;
    const parsedConfirm = AdminPaymentConfirmResponseSchema.parse(okConfirm.body);
    expect(parsedConfirm.orderStatus).toBe('PAID');
    expect(parsedConfirm.paymentStatus).toBe('PAID');
    expect(parsedConfirm.invoiceNo).toMatch(/^INV\/\d{4}\/\d{2}\/\d{6}$/);

    const invCount = await db.invoice.count({ where: { orderId: order.id } });
    expect(invCount).toBe(1);

    // Nota PDF benar-benar terbit dan dapat diunduh lewat signed URL
    const invMetaRes = await jsonReq('GET', `/api/v1/orders/${order.id}/invoice`, {
      token: userAToken,
    });
    expect(invMetaRes.status).toBe(200);
    const invMeta = InvoiceDetailResponseSchema.parse(invMetaRes.body);
    const pdfDownload = await binaryReq(invMeta.signedUrl);
    expect(pdfDownload.status).toBe(200);
    expect(pdfDownload.contentType).toBe('application/pdf');

    // Setelah PAID, User A tidak lagi menerima nomor rekening tujuan di GET /orders/:id/payment
    const postPaidInst = await jsonReq('GET', `/api/v1/orders/${order.id}/payment`, {
      token: userAToken,
    });
    expect(postPaidInst.status).toBe(200);
    const parsedPostPaid = PaymentInstructionResponseSchema.parse(postPaidInst.body);
    expect(parsedPostPaid.bankTransfer).toBeNull();
    expect(parsedPostPaid.qrisImageUrl).toBeNull();

    // Status log & Audit log tercatat lengkap
    const statusLogs = await db.statusLog.findMany({
      where: { entityId: { in: [order.id, createdPay.paymentId] } },
    });
    expect(
      statusLogs.some(
        (l) =>
          l.entityType === 'Payment' &&
          l.oldStatus === 'AWAITING_VERIFICATION' &&
          l.newStatus === 'PAID',
      ),
    ).toBe(true);
    expect(
      statusLogs.some(
        (l) =>
          l.entityType === 'Order' && l.oldStatus === 'PENDING_PAYMENT' && l.newStatus === 'PAID',
      ),
    ).toBe(true);

    const confirmAudit = await db.auditLog.findFirst({
      where: { entityType: 'Payment', entityId: createdPay.paymentId, action: 'PAYMENT_CONFIRM' },
    });
    expect(confirmAudit).not.toBeNull();

    // Setelah PAID, pesanan muncul di rekap Chef
    const chefAfter = await jsonReq('GET', `/api/v1/chef/recap?date=${orderDate}`, {
      token: chefToken,
    });
    expect(chefAfter.status).toBe(200);
    expect(JSON.stringify(chefAfter.body)).toContain('Catatan uji pembayaran manual');
  });

  it('order CANCELLED atau EXPIRED tidak bisa dikonfirmasi admin (409 CONFLICT)', async () => {
    // Kasus A: Order CANCELLED oleh user setelah unggah bukti
    const cancelledOrd = await createTestOrder(userAToken);
    await jsonReq('POST', `/api/v1/orders/${cancelledOrd.id}/pay`, {
      token: userAToken,
      body: { method: 'QRIS' },
    });
    const f1 = new FormData();
    f1.append('proof', new File([VALID_PNG_BYTES], 'p1.png', { type: 'image/png' }));
    expect(
      (
        await multipartReq('POST', `/api/v1/orders/${cancelledOrd.id}/payment/proof`, f1, {
          token: userAToken,
        })
      ).status,
    ).toBe(200);

    const cancelRes = await jsonReq('POST', `/api/v1/orders/${cancelledOrd.id}/cancel`, {
      token: userAToken,
    });
    expect(cancelRes.status).toBe(200);

    // Setelah order CANCELLED, user juga tidak bisa mengakses gambar QRIS lagi (409)
    const qrisAfterCancel = await binaryReq(
      `/api/v1/orders/${cancelledOrd.id}/payment/qris`,
      userAToken,
    );
    expect(qrisAfterCancel.status).toBe(409);

    const confirmCancelled = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${cancelledOrd.id}/payment/confirm`,
      { token: adminToken },
    );
    expect(confirmCancelled.status).toBe(409);
    expect(await db.invoice.count({ where: { orderId: cancelledOrd.id } })).toBe(0);

    // Kasus B: Order EXPIRED (meski payment masih AWAITING_VERIFICATION) tetap ditolak 409
    const expiredOrd = await createTestOrder(userAToken);
    await jsonReq('POST', `/api/v1/orders/${expiredOrd.id}/pay`, {
      token: userAToken,
      body: { method: 'BANK_TRANSFER' },
    });
    const f2 = new FormData();
    f2.append('proof', new File([VALID_PNG_BYTES], 'p2.png', { type: 'image/png' }));
    expect(
      (
        await multipartReq('POST', `/api/v1/orders/${expiredOrd.id}/payment/proof`, f2, {
          token: userAToken,
        })
      ).status,
    ).toBe(200);

    await db.order.update({
      where: { id: expiredOrd.id },
      data: { status: 'EXPIRED' },
    });

    const confirmExpired = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${expiredOrd.id}/payment/confirm`,
      { token: adminToken },
    );
    expect(confirmExpired.status).toBe(409);

    const afterExpired = await db.order.findUnique({
      where: { id: expiredOrd.id },
      include: { invoice: true },
    });
    expect(afterExpired?.status).toBe('EXPIRED');
    expect(afterExpired?.invoice).toBeNull();
  });

  it('penolakan admin wajib alasan, menambah waktu 2 jam sejak penolakan (tahan terhadap expireUnpaidOrders), menampilkan alasan ke user, dan mengizinkan unggah ulang hingga dikonfirmasi', async () => {
    const order = await createTestOrder(userAToken);
    const payRes = await jsonReq('POST', `/api/v1/orders/${order.id}/pay`, {
      token: userAToken,
      body: { method: 'BANK_TRANSFER' },
    });
    expect(payRes.status).toBe(201);
    const createdPay = PayResponseSchema.parse(payRes.body);

    const firstForm = new FormData();
    firstForm.append('proof', new File([VALID_PNG_BYTES], 'buram.png', { type: 'image/png' }));
    expect(
      (
        await multipartReq('POST', `/api/v1/orders/${order.id}/payment/proof`, firstForm, {
          token: userAToken,
        })
      ).status,
    ).toBe(200);

    // Simulasikan order sudah berusia 3 jam saat admin meninjau
    await db.order.update({
      where: { id: order.id },
      data: { createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
    });

    // Tolak tanpa alasan / alasan kosong / hanya tag HTML -> 400 VALIDATION_ERROR
    const emptyReject = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${order.id}/payment/reject`,
      { token: adminToken, body: { reason: '   ' } },
    );
    expect(emptyReject.status).toBe(400);

    const htmlOnlyReject = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${order.id}/payment/reject`,
      { token: adminToken, body: { reason: '<script>alert(1)</script>' } },
    );
    expect(htmlOnlyReject.status).toBe(400);

    // Tolak dengan alasan valid
    const beforeRejectMs = Date.now();
    const rejectRes = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${order.id}/payment/reject`,
      {
        token: adminToken,
        body: { reason: 'Foto bukti terpotong dan nominal kode unik tidak terlihat' },
      },
    );
    expect(rejectRes.status).toBe(200);
    const parsedReject = AdminPaymentRejectResponseSchema.parse(rejectRes.body);
    expect(parsedReject.paymentStatus).toBe('PENDING');
    expect(parsedReject.rejectionReason).toBe(
      'Foto bukti terpotong dan nominal kode unik tidak terlihat',
    );

    const newExpiredMs = new Date(parsedReject.expiredAt).getTime();
    expect(newExpiredMs).toBeGreaterThanOrEqual(beforeRejectMs + 2 * 60 * 60 * 1000 - 2000);
    expect(newExpiredMs).toBeLessThanOrEqual(Date.now() + 2 * 60 * 60 * 1000 + 5000);

    // Jalankan sweep kedaluwarsa -> order TIDAK boleh expired karena punya tambahan waktu 2 jam baru!
    await expireOverduePayments();
    await expireUnpaidOrders(2);

    // Alasan penolakan tampil ke user baik di GET /orders/:id maupun GET /orders/:id/payment
    const orderDetailRes = await jsonReq('GET', `/api/v1/orders/${order.id}`, {
      token: userAToken,
    });
    expect(orderDetailRes.status).toBe(200);
    const orderDetail = OrderDetailResponseSchema.parse(orderDetailRes.body);
    expect(orderDetail.status).toBe('PENDING_PAYMENT');
    expect(orderDetail.payment?.status).toBe('PENDING');
    expect(orderDetail.payment?.rejectionReason).toBe(
      'Foto bukti terpotong dan nominal kode unik tidak terlihat',
    );
    expect(orderDetail.payment?.latestProof?.reviewStatus).toBe('REJECTED');

    const instRes = await jsonReq('GET', `/api/v1/orders/${order.id}/payment`, {
      token: userAToken,
    });
    expect(instRes.status).toBe(200);
    const inst = PaymentInstructionResponseSchema.parse(instRes.body);
    expect(inst.rejectionReason).toBe('Foto bukti terpotong dan nominal kode unik tidak terlihat');

    // Audit log penolakan tercatat
    const rejectAudit = await db.auditLog.findFirst({
      where: { entityType: 'Payment', entityId: createdPay.paymentId, action: 'PAYMENT_REJECT' },
    });
    expect(rejectAudit).not.toBeNull();

    // User mengunggah ulang bukti baru yang jelas -> kembali AWAITING_VERIFICATION -> dikonfirmasi ADMIN -> PAID
    const retryForm = new FormData();
    retryForm.append('proof', new File([VALID_WEBP_BYTES], 'jelas.webp', { type: 'image/webp' }));
    const reuploadRes = await multipartReq(
      'POST',
      `/api/v1/orders/${order.id}/payment/proof`,
      retryForm,
      { token: userAToken },
    );
    expect(reuploadRes.status).toBe(200);
    expect(PaymentProofUploadResponseSchema.parse(reuploadRes.body).status).toBe(
      'AWAITING_VERIFICATION',
    );

    const finalConfirm = await jsonReq(
      'POST',
      `/api/v1/admin/orders/${order.id}/payment/confirm`,
      { token: adminToken },
    );
    expect(finalConfirm.status).toBe(200);
    expect(AdminPaymentConfirmResponseSchema.parse(finalConfirm.body).orderStatus).toBe('PAID');
  });
});
