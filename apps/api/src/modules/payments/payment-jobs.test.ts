import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@lokala/db';
import {
  createPayment,
  expireOverduePayments,
  expireUnpaidOrders,
  markPaidAndIssueInvoice,
  reconcilePendingPayments,
} from '../../lib/payment-service';
import { mockPaymentHook } from '../../lib/payment-providers/mock-payment-provider';

const db = new PrismaClient();

interface TestState {
  userId: string;
  packageId: string;
  orderExpiredId: string;
  paymentExpiredId: string;
  providerRefExpired: string;
  orderNotExpiredId: string;
  paymentNotExpiredId: string;
  providerRefNotExpired: string;
  orderPaidId: string;
  paymentPaidId: string;
  providerRefPaid: string;
  orderReconcilePaidId: string;
  paymentReconcilePaidId: string;
  providerRefReconcilePaid: string;
  orderReconcileExpiredId: string;
  paymentReconcileExpiredId: string;
  providerRefReconcileExpired: string;
  orderNoRefId: string;
  paymentNoRefId: string;
}

const testState: TestState = {
  userId: '',
  packageId: '',
  orderExpiredId: '',
  paymentExpiredId: '',
  providerRefExpired: '',
  orderNotExpiredId: '',
  paymentNotExpiredId: '',
  providerRefNotExpired: '',
  orderPaidId: '',
  paymentPaidId: '',
  providerRefPaid: '',
  orderReconcilePaidId: '',
  paymentReconcilePaidId: '',
  providerRefReconcilePaid: '',
  orderReconcileExpiredId: '',
  paymentReconcileExpiredId: '',
  providerRefReconcileExpired: '',
  orderNoRefId: '',
  paymentNoRefId: '',
};

const TEST_EMAIL = 'jobs-test-user@example.com';
const TEST_PASSWORD = 'TestPassword123!';

function present(value: string | undefined): value is string {
  return value !== undefined && value !== '';
}

function requireRef(ref: string | null): string {
  if (!ref) throw new Error('providerRef tidak boleh null');
  return ref;
}

function paymentIds(): string[] {
  return [
    testState.paymentExpiredId,
    testState.paymentNotExpiredId,
    testState.paymentPaidId,
    testState.paymentReconcilePaidId,
    testState.paymentReconcileExpiredId,
    testState.paymentNoRefId,
  ].filter(present);
}

function orderIds(): string[] {
  return [
    testState.orderExpiredId,
    testState.orderNotExpiredId,
    testState.orderPaidId,
    testState.orderReconcilePaidId,
    testState.orderReconcileExpiredId,
    testState.orderNoRefId,
  ].filter(present);
}

async function cleanup(): Promise<void> {
  await db.statusLog.deleteMany({
    where: { entityId: { in: paymentIds() } },
  });
  await db.invoice.deleteMany({
    where: { orderId: { in: orderIds() } },
  });
  await db.payment.deleteMany({ where: { id: { in: paymentIds() } } });
  await db.order.deleteMany({ where: { id: { in: orderIds() } } });
  await db.weeklyPackage.deleteMany({ where: { id: testState.packageId } });
  await db.user.deleteMany({ where: { email: TEST_EMAIL } });
  await db.setting.deleteMany({ where: { key: 'invoice_sequence' } });
  await db.setting.deleteMany({ where: { key: 'payment_window_hours' } });
  mockPaymentHook.clear();
}

describe('expireOverduePayments dan reconcilePendingPayments (M5)', () => {
  beforeAll(async () => {
    process.env.PAYMENT_PROVIDER = 'mock';

    const { hashPassword } = await import('../../lib/auth');
    const passwordHash = await hashPassword(TEST_PASSWORD);

    const user = await db.user.create({
      data: { email: TEST_EMAIL, passwordHash, role: 'USER' },
    });
    testState.userId = user.id;

    const now = Date.now();
    const past = new Date(now - 60 * 60 * 1000);
    const soon = new Date(now + 30 * 60 * 1000);

    const pkg = await db.weeklyPackage.create({
      data: {
        id: 'jobs-test-package-001',
        name: 'jobs-test-paket',
        price: 0,
        isPublished: true,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
        deliveryDays: 7,
      },
    });
    testState.packageId = pkg.id;

    await db.setting.upsert({
      where: { key: 'invoice_sequence' },
      update: { value: { year: 2026, month: 12, lastNumber: 0 } },
      create: {
        key: 'invoice_sequence',
        value: { year: 2026, month: 12, lastNumber: 0 },
        description: 'invoice sequence for job tests',
      },
    });

    const orderExpired = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 50000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderExpiredId = orderExpired.id;
    const payExpired = await createPayment({
      orderId: orderExpired.id,
      userId: user.id,
      method: 'QRIS',
    });
    testState.paymentExpiredId = payExpired.paymentId;
    testState.providerRefExpired = requireRef(payExpired.providerRef);
    await db.payment.update({
      where: { id: payExpired.paymentId },
      data: { expiredAt: past },
    });

    const orderNotExpired = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 60000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderNotExpiredId = orderNotExpired.id;
    const payNotExpired = await createPayment({
      orderId: orderNotExpired.id,
      userId: user.id,
      method: 'QRIS',
    });
    testState.paymentNotExpiredId = payNotExpired.paymentId;
    testState.providerRefNotExpired = requireRef(payNotExpired.providerRef);

    const orderPaid = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 70000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderPaidId = orderPaid.id;
    const payPaid = await createPayment({
      orderId: orderPaid.id,
      userId: user.id,
      method: 'QRIS',
    });
    testState.paymentPaidId = payPaid.paymentId;
    testState.providerRefPaid = requireRef(payPaid.providerRef);
    await db.payment.update({
      where: { id: payPaid.paymentId },
      data: { status: 'PAID', expiredAt: past, paidAt: new Date() },
    });
    await db.order.update({
      where: { id: orderPaid.id },
      data: { status: 'PAID' },
    });

    const orderReconcilePaid = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 80000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderReconcilePaidId = orderReconcilePaid.id;
    const payReconcilePaid = await createPayment({
      orderId: orderReconcilePaid.id,
      userId: user.id,
      method: 'QRIS',
    });
    testState.paymentReconcilePaidId = payReconcilePaid.paymentId;
    testState.providerRefReconcilePaid = requireRef(payReconcilePaid.providerRef);
    await db.payment.update({
      where: { id: payReconcilePaid.paymentId },
      data: { expiredAt: soon },
    });
    mockPaymentHook.setPaid(requireRef(payReconcilePaid.providerRef));

    const orderReconcileExpired = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 90000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderReconcileExpiredId = orderReconcileExpired.id;
    const payReconcileExpired = await createPayment({
      orderId: orderReconcileExpired.id,
      userId: user.id,
      method: 'QRIS',
    });
    testState.paymentReconcileExpiredId = payReconcileExpired.paymentId;
    testState.providerRefReconcileExpired = requireRef(payReconcileExpired.providerRef);
    await db.payment.update({
      where: { id: payReconcileExpired.paymentId },
      data: { expiredAt: soon },
    });
    mockPaymentHook.setExpired(requireRef(payReconcileExpired.providerRef));

    const orderNoRef = await db.order.create({
      data: {
        userId: user.id,
        weeklyPackageId: pkg.id,
        status: 'PENDING_PAYMENT',
        totalAmount: 10000,
        weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
        weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
      },
    });
    testState.orderNoRefId = orderNoRef.id;
    const paymentNoRef = await db.payment.create({
      data: {
        orderId: orderNoRef.id,
        method: 'QRIS',
        status: 'PENDING',
        amount: 10000,
        providerRef: null,
        expiredAt: soon,
        metadata: { provider: 'mock', method: 'QRIS' },
      },
    });
    testState.paymentNoRefId = paymentNoRef.id;
  });

  afterAll(async () => {
    await cleanup();
    await db.$disconnect();
  });

  describe('expireOverduePayments', () => {
    it('PENDING yang expiredAt-nya lewat menjadi EXPIRED, order juga EXPIRED', async () => {
      const results = await expireOverduePayments();
      const found = results.find((r) => r.paymentId === testState.paymentExpiredId);
      expect(found).toBeDefined();

      const payment = await db.payment.findUnique({
        where: { id: testState.paymentExpiredId },
      });
      expect(payment).not.toBeNull();
      if (!payment) throw new Error('payment tidak ditemukan');
      expect(payment.status).toBe('EXPIRED');

      const order = await db.order.findUnique({
        where: { id: testState.orderExpiredId },
      });
      expect(order).not.toBeNull();
      if (!order) throw new Error('order tidak ditemukan');
      expect(order.status).toBe('EXPIRED');
    });

    it('PENDING yang expiredAt-nya masih depan tidak berubah', async () => {
      await expireOverduePayments();

      const payment = await db.payment.findUnique({
        where: { id: testState.paymentNotExpiredId },
      });
      expect(payment).not.toBeNull();
      if (!payment) throw new Error('payment tidak ditemukan');
      expect(payment.status).toBe('PENDING');

      const order = await db.order.findUnique({
        where: { id: testState.orderNotExpiredId },
      });
      expect(order).not.toBeNull();
      if (!order) throw new Error('order tidak ditemukan');
      expect(order.status).toBe('PENDING_PAYMENT');
    });

    it('PAID yang expiredAt-nya lewat tidak disentuh, tetap PAID', async () => {
      await expireOverduePayments();

      const payment = await db.payment.findUnique({
        where: { id: testState.paymentPaidId },
      });
      expect(payment).not.toBeNull();
      if (!payment) throw new Error('payment tidak ditemukan');
      expect(payment.status).toBe('PAID');

      const order = await db.order.findUnique({
        where: { id: testState.orderPaidId },
      });
      expect(order).not.toBeNull();
      if (!order) throw new Error('order tidak ditemukan');
      expect(order.status).toBe('PAID');
    });
  });

  describe('reconcilePendingPayments', () => {
    it('PENDING mendekati kedaluwarsa yang lunas di gateway -> PAID + invoice', async () => {
      const results = await reconcilePendingPayments();

      const paidResult = results.find((r) => r.providerRef === testState.providerRefReconcilePaid);
      expect(paidResult).toBeDefined();
      if (!paidResult) throw new Error('hasil rekonsiliasi PAID tidak ditemukan');
      expect(paidResult.action).toBe('marked_paid');
      expect(paidResult.gatewayStatus).toBe('PAID');

      const payment = await db.payment.findUnique({
        where: { id: testState.paymentReconcilePaidId },
      });
      expect(payment).not.toBeNull();
      if (!payment) throw new Error('payment tidak ditemukan');
      expect(payment.status).toBe('PAID');

      const order = await db.order.findUnique({
        where: { id: testState.orderReconcilePaidId },
      });
      expect(order).not.toBeNull();
      if (!order) throw new Error('order tidak ditemukan');
      expect(order.status).toBe('PAID');

      const invoices = await db.invoice.findMany({
        where: { orderId: testState.orderReconcilePaidId },
      });
      expect(invoices.length).toBe(1);
      if (invoices.length > 0) {
        expect(invoices[0].invoiceNo).toMatch(/^INV\/\d{4}\/\d{2}\/\d{6}$/);
        expect(invoices[0].amount).toBe(80000);
      }
    });

    it('reconcile diulang tidak menggandakan invoice', async () => {
      const countBefore = await db.invoice.count({
        where: { orderId: testState.orderReconcilePaidId },
      });
      expect(countBefore).toBe(1);

      await reconcilePendingPayments();

      const countAfter = await db.invoice.count({
        where: { orderId: testState.orderReconcilePaidId },
      });
      expect(countAfter).toBe(1);
    });

    it('markPaidAndIssueInvoice idempotent saat dipanggil langsung dua kali', async () => {
      const result1 = await markPaidAndIssueInvoice({
        paymentId: testState.paymentReconcilePaidId,
        providerRef: testState.providerRefReconcilePaid,
      });
      expect(result1.alreadyPaid).toBe(true);

      const result2 = await markPaidAndIssueInvoice({
        paymentId: testState.paymentReconcilePaidId,
        providerRef: testState.providerRefReconcilePaid,
      });
      expect(result2.alreadyPaid).toBe(true);

      const count = await db.invoice.count({
        where: { orderId: testState.orderReconcilePaidId },
      });
      expect(count).toBe(1);
    });

    it('PENDING yang gateway bilang EXPIRED -> EXPIRED', async () => {
      // Buat data terisolasi agar tidak bentrok dengan tes PAID yang sudah
      // memproses paymentReconcileExpiredId (sudah EXPIRED, tidak PENDING).
      const now = Date.now();
      const soon = new Date(now + 30 * 60 * 1000);
      const order = await db.order.create({
        data: {
          userId: testState.userId,
          weeklyPackageId: testState.packageId,
          status: 'PENDING_PAYMENT',
          totalAmount: 95000,
          weekStart: new Date(now - 2 * 24 * 60 * 60 * 1000),
          weekEnd: new Date(now + 5 * 24 * 60 * 60 * 1000),
        },
      });
      const payment = await createPayment({
        orderId: order.id,
        userId: testState.userId,
        method: 'QRIS',
      });
      testState.providerRefExpired = requireRef(payment.providerRef);
      await db.payment.update({
        where: { id: payment.paymentId },
        data: { expiredAt: soon },
      });
      const providerRef = requireRef(payment.providerRef);
      mockPaymentHook.setExpired(providerRef);

      const results = await reconcilePendingPayments();

      const expiredResult = results.find(
        (r) => r.providerRef === providerRef,
      );
      expect(expiredResult).toBeDefined();
      if (!expiredResult) throw new Error('hasil rekonsiliasi EXPIRED tidak ditemukan');
      expect(expiredResult.action).toBe('updated');
      expect(expiredResult.gatewayStatus).toBe('EXPIRED');

      const updated = await db.payment.findUnique({
        where: { id: payment.paymentId },
      });
      expect(updated).not.toBeNull();
      if (!updated) throw new Error('payment tidak ditemukan');
      expect(updated.status).toBe('EXPIRED');

      const orderAfter = await db.order.findUnique({ where: { id: order.id } });
      expect(orderAfter).not.toBeNull();
      if (!orderAfter) throw new Error('order tidak ditemukan');
      expect(orderAfter.status).toBe('EXPIRED');

      await db.statusLog.deleteMany({ where: { entityId: payment.paymentId } });
      await db.invoice.deleteMany({ where: { orderId: order.id } });
      await db.payment.delete({ where: { id: payment.paymentId } });
      await db.order.delete({ where: { id: order.id } });
    });

    it('providerRef kosong -> dilewati, tidak error, status tetap PENDING', async () => {
      const results = await reconcilePendingPayments();

      const skippedResult = results.find((r) => r.providerRef === '');
      expect(skippedResult).toBeDefined();
      if (!skippedResult) throw new Error('hasil rekonsiliasi skipped tidak ditemukan');
      expect(skippedResult.action).toBe('skipped');

      const payment = await db.payment.findUnique({
        where: { id: testState.paymentNoRefId },
      });
      expect(payment).not.toBeNull();
      if (!payment) throw new Error('payment tidak ditemukan');
      expect(payment.status).toBe('PENDING');
    });
  });

  describe('expireUnpaidOrders (2 jam tanpa pembayaran)', () => {
    it('order PENDING_PAYMENT > 2 jam tanpa Payment otomatis EXPIRED & OrderDay CANCELLED, < 2 jam tetap PENDING_PAYMENT', async () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);

      const oldOrder = await db.order.create({
        data: {
          userId: testState.userId,
          weeklyPackageId: testState.packageId,
          status: 'PENDING_PAYMENT',
          totalAmount: 100000,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-19T00:00:00Z'),
          createdAt: threeHoursAgo,
          orderDays: {
            create: [{ dayOfWeek: 1, mealSlot: 'LUNCH', quantity: 1, status: 'SCHEDULED', dayPrice: 100000 }],
          },
        },
      });

      const freshOrder = await db.order.create({
        data: {
          userId: testState.userId,
          weeklyPackageId: testState.packageId,
          status: 'PENDING_PAYMENT',
          totalAmount: 100000,
          weekStart: new Date('2026-12-14T00:00:00Z'),
          weekEnd: new Date('2026-12-19T00:00:00Z'),
          createdAt: thirtyMinsAgo,
          orderDays: {
            create: [{ dayOfWeek: 2, mealSlot: 'LUNCH', quantity: 1, status: 'SCHEDULED', dayPrice: 100000 }],
          },
        },
      });

      try {
        const results = await expireUnpaidOrders(2);
        expect(results.some((r) => r.orderId === oldOrder.id)).toBe(true);
        expect(results.some((r) => r.orderId === freshOrder.id)).toBe(false);

        const oldAfter = await db.order.findUnique({
          where: { id: oldOrder.id },
          include: { orderDays: true },
        });
        expect(oldAfter?.status).toBe('EXPIRED');
        expect(oldAfter?.orderDays.every((d) => d.status === 'CANCELLED')).toBe(true);

        const freshAfter = await db.order.findUnique({
          where: { id: freshOrder.id },
          include: { orderDays: true },
        });
        expect(freshAfter?.status).toBe('PENDING_PAYMENT');
        expect(freshAfter?.orderDays.every((d) => d.status === 'SCHEDULED')).toBe(true);
      } finally {
        await db.statusLog.deleteMany({ where: { entityId: { in: [oldOrder.id, freshOrder.id] } } });
        await db.orderDay.deleteMany({ where: { orderId: { in: [oldOrder.id, freshOrder.id] } } });
        await db.order.deleteMany({ where: { id: { in: [oldOrder.id, freshOrder.id] } } });
      }
    });
  });
});
