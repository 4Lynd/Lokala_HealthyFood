const DAY_LABELS: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
};

const MEAL_SLOT_LABELS: Record<string, string> = {
  LUNCH: 'Makan Siang (LUNCH)',
  DINNER: 'Makan Malam (DINNER)',
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draf',
  PENDING_PAYMENT: 'Menunggu Pembayaran',
  PAID: 'Lunas',
  EXPIRED: 'Kedaluwarsa',
  CANCELLED: 'Dibatalkan',
};

const ORDER_DAY_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Terjadwal',
  CANCEL_PENDING: 'Menunggu Pembatalan',
  CANCELLED: 'Dibatalkan',
  IN_PRODUCTION: 'Sedang Dimasak',
  READY: 'Siap Antar',
  OUT_FOR_DELIVERY: 'Sedang Diantar',
  DELIVERED: 'Terkirim',
  FAILED: 'Gagal Antar',
};

const REFUND_STATUS_LABELS: Record<string, string> = {
  REQUESTED: 'Menunggu Persetujuan',
  APPROVED: 'Disetujui (Siap Transfer)',
  REJECTED: 'Ditolak',
  PROCESSING: 'Sedang Diproses',
  REFUNDED: 'Dana Dikembalikan',
  FAILED: 'Gagal Refund',
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin Operasional',
  CHEF: 'Chef Dapur',
  COURIER: 'Kurir Pengantaran',
  USER: 'Pelanggan',
};

export function formatRefundStatus(status: string): string {
  return REFUND_STATUS_LABELS[status] ?? status;
}

export function formatUserRole(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

export function todayJakartaDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatRupiah(amount: number): string {
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.abs(amount));
  return amount < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatRupiahDecimal(amount: number): string {
  const formatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return amount < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function menuPhotoUrl(imagePath: string | null | undefined): string | null {
  if (!imagePath) return null;
  return `/api/v1/menu-photos/${encodeURIComponent(imagePath)}`;
}

export function formatDeliveryFee(fee: number): string {
  if (fee === 0) return 'Gratis';
  return formatRupiah(fee);
}

export function formatDayOfWeek(dayOfWeek: number): string {
  return DAY_LABELS[dayOfWeek] ?? `Hari ${dayOfWeek}`;
}

export function formatMealSlot(slot: string): string {
  return MEAL_SLOT_LABELS[slot] ?? slot;
}

export function formatOrderStatus(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function formatOrderDayStatus(status: string): string {
  return ORDER_DAY_STATUS_LABELS[status] ?? status;
}

export function formatJakartaDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatJakartaDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export type CheckoutErrorKind =
  | 'missing_address'
  | 'out_of_range'
  | 'cutoff_passed'
  | 'zero_price'
  | 'other';

export interface ClassifiedCheckoutError {
  kind: CheckoutErrorKind;
  title: string;
  message: string;
  needsAddressAction: boolean;
}

export function classifyCheckoutError(input: {
  status: number;
  code: string;
  message: string;
}): ClassifiedCheckoutError {
  const lower = input.message.toLowerCase();

  if (input.status === 409 && lower.includes('alamat wajib diisi')) {
    return {
      kind: 'missing_address',
      title: 'Alamat Pengantaran Belum Diisi',
      message: input.message,
      needsAddressAction: true,
    };
  }

  if (
    input.status === 409 &&
    (lower.includes('luar jangkauan') || lower.includes('koordinat'))
  ) {
    return {
      kind: 'out_of_range',
      title: 'Alamat di Luar Jangkauan Pengantaran',
      message: input.message,
      needsAddressAction: true,
    };
  }

  if (input.status === 409 && lower.includes('batas pemesanan')) {
    return {
      kind: 'cutoff_passed',
      title: 'Batas Waktu Pemesanan (Cut-off) Terlewat',
      message: input.message,
      needsAddressAction: false,
    };
  }

  if (input.status === 400 && lower.includes('harga sesi') && lower.includes('belum ditetapkan')) {
    return {
      kind: 'zero_price',
      title: 'Harga Sesi Belum Ditetapkan',
      message: input.message,
      needsAddressAction: false,
    };
  }

  return {
    kind: 'other',
    title: `Pesanan Tidak Dapat Diproses (${input.code})`,
    message: input.message,
    needsAddressAction: false,
  };
}

export function extractApiError(
  err: unknown,
  fallbackMessage: string,
): { code: string; message: string } {
  if (typeof err === 'object' && err !== null && 'error' in err) {
    const inner = (err as { error?: { code?: unknown; message?: unknown } }).error;
    if (inner && typeof inner.message === 'string') {
      return {
        code: typeof inner.code === 'string' ? inner.code : 'INTERNAL_ERROR',
        message: inner.message,
      };
    }
  }
  return { code: 'INTERNAL_ERROR', message: fallbackMessage };
}
