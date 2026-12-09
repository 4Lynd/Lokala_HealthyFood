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

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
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
