// Loader setting jadwal sesi (meal_slot_windows, order_cutoff_hours, cancellation_window_hours).
import { Prisma } from '@lokala/db';
import {
  CANCELLATION_WINDOW_HOURS_DEFAULT,
  CANCELLATION_WINDOW_HOURS_KEY,
  MEAL_SLOT_WINDOWS_DEFAULT,
  MEAL_SLOT_WINDOWS_KEY,
  MealSlotWindowsSchema,
  ORDER_CUTOFF_HOURS_DEFAULT,
  ORDER_CUTOFF_HOURS_KEY,
  type MealSlotWindows,
} from '@lokala/shared';
import { db } from './db';

export interface ScheduleSettings {
  windows: MealSlotWindows;
  orderCutoffHours: number;
  cancellationWindowHours: number;
}

function readNonNegativeHours(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

/**
 * Baca setting jadwal sesi dari DB (atau dalam transaksi Prisma).
 * Jika setting belum ada atau tidak valid, gunakan nilai default.
 */
export async function loadScheduleSettings(
  client: Prisma.TransactionClient | typeof db = db,
): Promise<ScheduleSettings> {
  const settings = await client.setting.findMany({
    where: {
      key: {
        in: [
          MEAL_SLOT_WINDOWS_KEY,
          ORDER_CUTOFF_HOURS_KEY,
          CANCELLATION_WINDOW_HOURS_KEY,
        ],
      },
    },
  });

  const values: Record<string, unknown> = {};
  for (const s of settings) {
    values[s.key] = s.value;
  }

  const parsedWindows = MealSlotWindowsSchema.safeParse(values[MEAL_SLOT_WINDOWS_KEY]);
  const windows = parsedWindows.success ? parsedWindows.data : MEAL_SLOT_WINDOWS_DEFAULT;

  return {
    windows,
    orderCutoffHours: readNonNegativeHours(
      values[ORDER_CUTOFF_HOURS_KEY],
      ORDER_CUTOFF_HOURS_DEFAULT,
    ),
    cancellationWindowHours: readNonNegativeHours(
      values[CANCELLATION_WINDOW_HOURS_KEY],
      CANCELLATION_WINDOW_HOURS_DEFAULT,
    ),
  };
}
