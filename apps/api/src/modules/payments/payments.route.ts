// Payment endpoints (M5 + Manual Payment):
// - POST /orders/:id/pay (USER: pilih metode & buat instruksi pembayaran)
// - GET /orders/:id/payment (USER pemilik / ADMIN: baca instruksi pembayaran & status bukti)
// - GET /orders/:id/payment/qris (USER pemilik order PENDING_PAYMENT / ADMIN: gambar QRIS DANA Bisnis)
// - POST /orders/:id/payment/proof (USER pemilik: unggah bukti bayar JPEG/PNG/WebP maks 5 MB)
// - GET /orders/:id/payment/proof (USER pemilik / ADMIN: lihat gambar bukti bayar)
// - POST /admin/orders/:id/payment/confirm (ADMIN: konfirmasi pembayaran manual -> PAID + nota PDF)
// - POST /admin/orders/:id/payment/reject (ADMIN: tolak bukti bayar dengan alasan wajib + tambah 2 jam)
import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  AdminPaymentConfirmResponseSchema,
  AdminPaymentRejectBodySchema,
  AdminPaymentRejectResponseSchema,
  PaymentInstructionResponseSchema,
  PaymentProofUploadResponseSchema,
  PayRequestSchema,
  PayResponseSchema,
} from '@lokala/shared';
import { db } from '../../lib/db';
import { bearerSecurity, createOpenAPIApp, jsonErrorResponse } from '../../lib/openapi';
import { getPaymentProvider } from '../../lib/payment-provider';
import { validatePaymentImageFile } from '../../lib/payment-proof-storage';
import {
  confirmManualPayment,
  createPayment,
  getOrderPaymentInstruction,
  readOrderPaymentProofImage,
  readOrderPaymentQrisImage,
  rejectManualPayment,
  submitManualPaymentProof,
} from '../../lib/payment-service';
import { getClientIp, rateLimit } from '../../lib/rate-limit';
import { requireAuth, requireRole, type AuthVariables } from '../../middleware/auth';

const app = createOpenAPIApp<{ Variables: AuthVariables }>();

const OrderIdParamSchema = z.object({ id: z.string().min(1) });

function proofUploadKeyGenerator(c: Context): string {
  if (process.env.NODE_ENV === 'test') {
    const override = c.req.header('x-rate-limit-key');
    if (override) {
      return override;
    }
  }
  const userVar: unknown = c.get('user');
  const userId =
    typeof userVar === 'object' &&
    userVar !== null &&
    'id' in userVar &&
    typeof userVar.id === 'string'
      ? userVar.id
      : 'anon';
  return `proof-upload:${getClientIp(c)}:${userId}`;
}

const proofUploadRateLimit = rateLimit({
  windowMs: 60_000,
  max: 10,
  keyGenerator: proofUploadKeyGenerator,
});

const payOrderRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/pay',
  tags: ['Payments'],
  summary: 'Buat instruksi pembayaran untuk pesanan (QRIS / Transfer Bank / VA)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER')] as const,
  request: {
    params: OrderIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PayRequestSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Instruksi pembayaran berhasil dibuat',
      content: {
        'application/json': {
          schema: PayResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Input tidak valid atau metode pembayaran tidak sesuai mode'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Status pesanan tidak menunggu pembayaran, pembayaran sudah ada, atau tujuan bayar belum dikonfigurasi'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(payOrderRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: userId } = c.get('user');
  const input = c.req.valid('json');
  const provider = getPaymentProvider();

  if (provider.name === 'manual' && input.method === 'VA') {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Metode Virtual Account tidak tersedia; pilih QRIS atau BANK_TRANSFER',
        },
      },
      400,
    );
  }

  if (provider.name === 'mock') {
    if (input.method === 'BANK_TRANSFER') {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Metode BANK_TRANSFER hanya tersedia pada mode pembayaran manual',
          },
        },
        400,
      );
    }
    if (input.method === 'VA' && !input.bank) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Bank wajib diisi untuk VA' } },
        400,
      );
    }
  }

  try {
    const result = await createPayment({
      orderId,
      userId,
      method: input.method,
      bank: input.bank ?? null,
    });
    return c.json(
      PayResponseSchema.parse({
        paymentId: result.paymentId,
        method: result.method,
        status: result.status,
        amount: result.amount,
        uniqueCode: result.uniqueCode,
        payableAmount: result.payableAmount,
        providerRef: result.providerRef,
        qrString: result.qrString,
        vaNumber: result.vaNumber,
        qrisImageUrl: result.qrisImageUrl,
        bankTransfer: result.bankTransfer,
        expiredAt:
          result.expiredAt instanceof Date
            ? result.expiredAt.toISOString()
            : result.expiredAt,
      }),
      201,
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND' || code === 'ORDER_NOT_OWNED') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (code === 'ORDER_NOT_PENDING_PAYMENT') {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Pesanan tidak dalam status menunggu pembayaran' } },
        409,
      );
    }
    if (code === 'PAYMENT_ALREADY_EXISTS') {
      return c.json(
        {
          error: {
            code: 'PAYMENT_ALREADY_EXISTS',
            message: 'Pembayaran sudah ada untuk pesanan ini',
          },
        },
        409,
      );
    }
    if (code === 'QRIS_SETTING_NOT_CONFIGURED') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Gambar QRIS belum dikonfigurasi oleh admin',
          },
        },
        409,
      );
    }
    if (code === 'BANK_SETTING_NOT_CONFIGURED') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Rekening bank tujuan belum dikonfigurasi oleh admin',
          },
        },
        409,
      );
    }
    if (code === 'UNIQUE_CODE_EXHAUSTED') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Kode unik pembayaran sedang penuh, silakan coba beberapa saat lagi',
          },
        },
        409,
      );
    }
    if (code === 'INVALID_AMOUNT' || code === 'METHOD_NOT_SUPPORTED') {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Metode atau nominal pembayaran tidak valid' } },
        400,
      );
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }
});

// ---- GET /api/v1/orders/:id/payment (USER pemilik / ADMIN: instruksi bayar & status bukti) ----
const getOrderPaymentRoute = createRoute({
  method: 'get',
  path: '/orders/{id}/payment',
  tags: ['Payments'],
  summary: 'Ambil instruksi pembayaran, kode unik, tujuan bayar, dan status bukti pesanan',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER', 'ADMIN')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Instruksi dan status pembayaran pesanan',
      content: {
        'application/json': {
          schema: PaymentInstructionResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan atau pembayaran tidak ditemukan'),
  },
});

app.openapi(getOrderPaymentRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const user = c.get('user');

  try {
    const instruction = await getOrderPaymentInstruction({
      orderId,
      requesterId: user.id,
      requesterRole: user.role,
    });
    return c.json(PaymentInstructionResponseSchema.parse(instruction), 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND' || code === 'ORDER_NOT_OWNED') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (code === 'PAYMENT_NOT_FOUND') {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Pembayaran belum dibuat untuk pesanan ini' } },
        404,
      );
    }
    throw err;
  }
});

// ---- GET /api/v1/orders/:id/payment/qris (USER pemilik order PENDING_PAYMENT / ADMIN) ----
const getOrderPaymentQrisRoute = createRoute({
  method: 'get',
  path: '/orders/{id}/payment/qris',
  tags: ['Payments'],
  summary: 'Unduh gambar QRIS DANA Bisnis untuk pesanan yang sedang menunggu pembayaran',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER', 'ADMIN')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'File gambar QRIS DANA Bisnis',
      content: {
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan atau gambar QRIS tidak ditemukan'),
    409: jsonErrorResponse('Pesanan tidak lagi menunggu pembayaran'),
  },
});

app.openapi(getOrderPaymentQrisRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const user = c.get('user');

  try {
    const file = await readOrderPaymentQrisImage({
      orderId,
      requesterId: user.id,
      requesterRole: user.role,
    });
    return c.body(new Uint8Array(file.bytes), 200, {
      'Content-Type': file.type,
      'Cache-Control': 'private, no-store',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (
      code === 'ORDER_NOT_FOUND' ||
      code === 'ORDER_NOT_OWNED' ||
      code === 'QRIS_IMAGE_NOT_FOUND'
    ) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Gambar QRIS tidak ditemukan' } },
        404,
      );
    }
    if (code === 'ORDER_NOT_PENDING_PAYMENT') {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Instruksi QRIS hanya tersedia untuk pesanan menunggu pembayaran',
          },
        },
        409,
      );
    }
    throw err;
  }
});

// ---- POST /api/v1/orders/:id/payment/proof (USER pemilik: unggah bukti pembayaran) ----
const uploadPaymentProofRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/payment/proof',
  tags: ['Payments'],
  summary: 'Unggah bukti pembayaran (JPEG/PNG/WebP, maks 5 MB) untuk pesanan milik user',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER'), proofUploadRateLimit] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Bukti pembayaran berhasil diunggah dan menunggu verifikasi admin',
      content: {
        'application/json': {
          schema: PaymentProofUploadResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('File bukti tidak ada, format tidak didukung, atau melebihi 5 MB'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Pesanan/pembayaran tidak menerima unggahan bukti baru atau sudah kedaluwarsa'),
    429: jsonErrorResponse('Terlalu banyak percobaan unggah bukti'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(uploadPaymentProofRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: userId } = c.get('user');

  // Cek kepemilikan terlebih dahulu agar percobaan IDOR selalu dibalas 404 sebelum memproses file.
  const ownedOrder = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true },
  });
  if (!ownedOrder || ownedOrder.userId !== userId) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
  }

  const formData = await c.req.formData().catch(() => null);
  const rawEntry = formData?.get('proof') ?? formData?.get('photo');
  if (!(rawEntry instanceof File)) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Bukti pembayaran wajib diunggah berupa file gambar',
        },
      },
      400,
    );
  }

  const validated = await validatePaymentImageFile(rawEntry, 'File bukti pembayaran kosong');
  if (!validated.ok) {
    return c.json({ error: { code: 'VALIDATION_ERROR', message: validated.message } }, 400);
  }

  try {
    const uploaded = await submitManualPaymentProof({
      orderId,
      userId,
      fileType: validated.type,
      fileBytes: validated.bytes,
    });
    return c.json(PaymentProofUploadResponseSchema.parse(uploaded), 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND' || code === 'ORDER_NOT_OWNED') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (
      code === 'ORDER_NOT_PENDING_PAYMENT' ||
      code === 'PAYMENT_NOT_FOUND' ||
      code === 'PAYMENT_NOT_ACCEPTING_PROOF' ||
      code === 'PAYMENT_EXPIRED'
    ) {
      const msg =
        code === 'PAYMENT_NOT_FOUND'
          ? 'Pilih metode pembayaran terlebih dahulu sebelum mengunggah bukti'
          : code === 'PAYMENT_EXPIRED'
            ? 'Batas waktu pembayaran telah habis'
            : 'Pembayaran tidak sedang menunggu unggahan bukti';
      return c.json({ error: { code: 'CONFLICT', message: msg } }, 409);
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }
});

// ---- GET /api/v1/orders/:id/payment/proof (ADMIN atau USER pemilik order) ----
const getPaymentProofRoute = createRoute({
  method: 'get',
  path: '/orders/{id}/payment/proof',
  tags: ['Payments'],
  summary: 'Lihat gambar bukti pembayaran pesanan (hanya Admin dan pemilik pesanan)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('USER', 'ADMIN')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'File gambar bukti pembayaran',
      content: {
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan atau bukti pembayaran tidak ditemukan'),
  },
});

app.openapi(getPaymentProofRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const user = c.get('user');

  try {
    const file = await readOrderPaymentProofImage({
      orderId,
      requesterId: user.id,
      requesterRole: user.role,
    });
    return c.body(new Uint8Array(file.bytes), 200, {
      'Content-Type': file.type,
      'Cache-Control': 'private, no-store',
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (
      code === 'ORDER_NOT_FOUND' ||
      code === 'ORDER_NOT_OWNED' ||
      code === 'PROOF_NOT_FOUND'
    ) {
      return c.json(
        { error: { code: 'NOT_FOUND', message: 'Bukti pembayaran tidak ditemukan' } },
        404,
      );
    }
    throw err;
  }
});

// ---- POST /api/v1/admin/orders/:id/payment/confirm (ADMIN: konfirmasi pembayaran manual) ----
const adminConfirmPaymentRoute = createRoute({
  method: 'post',
  path: '/admin/orders/{id}/payment/confirm',
  tags: ['Admin', 'Payments'],
  summary: 'Konfirmasi pembayaran manual menunggu verifikasi dan terbitkan nota PDF (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Pembayaran berhasil dikonfirmasi lunas dan nota diterbitkan',
      content: {
        'application/json': {
          schema: AdminPaymentConfirmResponseSchema,
        },
      },
    },
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Pesanan sudah dibatalkan/kedaluwarsa atau pembayaran tidak menunggu verifikasi'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(adminConfirmPaymentRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: adminId } = c.get('user');

  try {
    const confirmed = await confirmManualPayment({ orderId, adminId });
    return c.json(AdminPaymentConfirmResponseSchema.parse(confirmed), 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'ORDER_NOT_FOUND') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (
      code === 'ORDER_NOT_PENDING_PAYMENT' ||
      code === 'PAYMENT_NOT_FOUND' ||
      code === 'PAYMENT_NOT_AWAITING_VERIFICATION'
    ) {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Hanya pembayaran menunggu verifikasi pada pesanan aktif yang dapat dikonfirmasi',
          },
        },
        409,
      );
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }
});

// ---- POST /api/v1/admin/orders/:id/payment/reject (ADMIN: tolak bukti pembayaran manual) ----
const adminRejectPaymentRoute = createRoute({
  method: 'post',
  path: '/admin/orders/{id}/payment/reject',
  tags: ['Admin', 'Payments'],
  summary: 'Tolak bukti pembayaran manual dengan alasan wajib dan perpanjang waktu 2 jam (Admin)',
  security: bearerSecurity,
  middleware: [requireAuth, requireRole('ADMIN')] as const,
  request: {
    params: OrderIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AdminPaymentRejectBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Bukti pembayaran ditolak dan waktu unggah ulang diperpanjang 2 jam',
      content: {
        'application/json': {
          schema: AdminPaymentRejectResponseSchema,
        },
      },
    },
    400: jsonErrorResponse('Alasan penolakan tidak valid atau kosong'),
    401: jsonErrorResponse('Tidak terautentikasi'),
    403: jsonErrorResponse('Akses ditolak'),
    404: jsonErrorResponse('Pesanan tidak ditemukan'),
    409: jsonErrorResponse('Pesanan tidak aktif atau pembayaran tidak menunggu verifikasi'),
    500: jsonErrorResponse('Terjadi kesalahan pada server'),
  },
});

app.openapi(adminRejectPaymentRoute, async (c) => {
  const { id: orderId } = c.req.valid('param');
  const { id: adminId } = c.get('user');
  const input = c.req.valid('json');

  try {
    const rejected = await rejectManualPayment({
      orderId,
      adminId,
      reason: input.reason,
    });
    return c.json(AdminPaymentRejectResponseSchema.parse(rejected), 200);
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'REJECTION_REASON_REQUIRED') {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Alasan penolakan wajib diisi' } },
        400,
      );
    }
    if (code === 'ORDER_NOT_FOUND') {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Pesanan tidak ditemukan' } }, 404);
    }
    if (
      code === 'ORDER_NOT_PENDING_PAYMENT' ||
      code === 'PAYMENT_NOT_FOUND' ||
      code === 'PAYMENT_NOT_AWAITING_VERIFICATION'
    ) {
      return c.json(
        {
          error: {
            code: 'CONFLICT',
            message: 'Hanya pembayaran menunggu verifikasi pada pesanan aktif yang dapat ditolak',
          },
        },
        409,
      );
    }
    return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } }, 500);
  }
});

export default app;
export { app };
