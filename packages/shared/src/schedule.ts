// Helper tanggal dan jadwal operasional lokala (Asia/Jakarta, WIB, UTC+7).
// Dipakai bersama oleh chef, assignments, orders, dan refund-service.
import type { MealSlot } from './packages';
import type { MealSlotWindows } from './settings';

export const OPERATIONAL_TIMEZONE = 'Asia/Jakarta';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;
const JAKARTA_OFFSET_MS = 7 * MS_PER_HOUR;

const WD_SHORT_TO_DOW: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const jakartaDateParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: OPERATIONAL_TIMEZONE,
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
});

function extractJakartaDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  weekday: string;
} {
  const parts = jakartaDateParts.formatToParts(date);
  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  return {
    year: getNum('year'),
    month: getNum('month'),
    day: getNum('day'),
    weekday,
  };
}

/**
 * Konversi string tanggal YYYY-MM-DD ke dayOfWeek (1=Senin..7=Minggu)
 * dalam zona Asia/Jakarta.
 */
export function dateToDayOfWeek(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const { weekday } = extractJakartaDateParts(d);
  return WD_SHORT_TO_DOW[weekday];
}

/**
 * Tanggal kalender (YYYY-MM-DD, Asia/Jakarta) untuk satu OrderDay:
 * weekStart + (dayOfWeek - 1) hari dalam zona Asia/Jakarta (WIB, UTC+7).
 * Indonesia tidak memiliki DST, sehingga menambah 24 jam dari 12:00 UTC
 * (= 19:00 WIB) memajukan kalender tanggal secara akurat.
 */
export function orderDayDateString(weekStart: Date, dayOfWeek: number): string {
  const ws = extractJakartaDateParts(weekStart);
  const offsetDays = dayOfWeek - 1;
  const target = new Date(
    Date.UTC(ws.year, ws.month - 1, ws.day, 12, 0, 0) + offsetDays * MS_PER_DAY,
  );
  const tp = extractJakartaDateParts(target);
  return `${String(tp.year).padStart(4, '0')}-${String(tp.month).padStart(2, '0')}-${String(tp.day).padStart(2, '0')}`;
}

/**
 * Konversi tanggal kalender WIB (YYYY-MM-DD) dan jam WIB (HH:MM) menjadi Date UTC.
 */
export function jakartaDateTimeToUtc(dateStr: string, timeHHMM: string): Date {
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const [hourStr, minuteStr] = timeHHMM.split(':');
  const utcAtWibWallClock = Date.UTC(
    Number(yearStr),
    Number(monthStr) - 1,
    Number(dayStr),
    Number(hourStr),
    Number(minuteStr),
    0,
    0,
  );
  return new Date(utcAtWibWallClock - JAKARTA_OFFSET_MS);
}

/**
 * Waktu mulai masak (chefStart) untuk satu OrderDay dalam UTC.
 */
export function sessionChefStartUtc(args: {
  weekStart: Date;
  dayOfWeek: number;
  mealSlot: MealSlot;
  windows: MealSlotWindows;
}): Date {
  const dateStr = orderDayDateString(args.weekStart, args.dayOfWeek);
  const chefStart = args.windows[args.mealSlot].chefStart;
  return jakartaDateTimeToUtc(dateStr, chefStart);
}

/**
 * Batas waktu (deadline) untuk satu sesi, dihitung `hoursBeforeChefStart` jam
 * sebelum `chefStart` sesi itu di tanggal order day-nya (WIB).
 */
export function sessionDeadlineUtc(args: {
  weekStart: Date;
  dayOfWeek: number;
  mealSlot: MealSlot;
  windows: MealSlotWindows;
  hoursBeforeChefStart: number;
}): Date {
  const chefStartUtc = sessionChefStartUtc(args);
  return new Date(chefStartUtc.getTime() - args.hoursBeforeChefStart * MS_PER_HOUR);
}

/**
 * Apakah waktu `now` sudah mencapai atau melewati `deadline`?
 * Tepat di batas (now === deadline) dianggap sudah lewat/ditutup.
 */
export function isPastDeadline(now: Date, deadline: Date): boolean {
  return now.getTime() >= deadline.getTime();
}

/** Mengembalikan tanggal hari ini di zona Asia/Jakarta dalam format YYYY-MM-DD. */
export function jakartaTodayDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: OPERATIONAL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
