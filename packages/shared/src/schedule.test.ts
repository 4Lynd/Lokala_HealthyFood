import { describe, it, expect } from 'vitest';
import {
  orderDayDateString,
  dateToDayOfWeek,
  jakartaDateTimeToUtc,
  sessionChefStartUtc,
  sessionDeadlineUtc,
  isPastDeadline,
} from './schedule';
import { MEAL_SLOT_WINDOWS_DEFAULT } from './settings';

describe('Schedule helper (Asia/Jakarta)', () => {
  it('lintas tengah malam: weekStart 17:00 UTC hari sebelumnya menghasilkan tanggal WIB yang benar', () => {
    // 2026-12-06T17:00:00Z = 2026-12-07T00:00:00+07:00 (Senin WIB)
    const weekStart = new Date('2026-12-06T17:00:00.000Z');
    expect(orderDayDateString(weekStart, 1)).toBe('2026-12-07');
    expect(orderDayDateString(weekStart, 2)).toBe('2026-12-08');
    expect(orderDayDateString(weekStart, 3)).toBe('2026-12-09');
    expect(orderDayDateString(weekStart, 6)).toBe('2026-12-12');
    expect(dateToDayOfWeek('2026-12-07')).toBe(1);
    expect(dateToDayOfWeek('2026-12-12')).toBe(6);
  });

  it('menghitung chefStart dan deadline 12 jam sebelum chefStart dalam WIB', () => {
    const weekStart = new Date('2026-12-06T17:00:00.000Z'); // Senin 2026-12-07 WIB
    // Rabu (dayOfWeek=3) = 2026-12-09 WIB
    const lunchStart = sessionChefStartUtc({
      weekStart,
      dayOfWeek: 3,
      mealSlot: 'LUNCH',
      windows: MEAL_SLOT_WINDOWS_DEFAULT,
    });
    expect(lunchStart.toISOString()).toBe('2026-12-09T01:00:00.000Z'); // 08:00 WIB

    const lunchDeadline = sessionDeadlineUtc({
      weekStart,
      dayOfWeek: 3,
      mealSlot: 'LUNCH',
      windows: MEAL_SLOT_WINDOWS_DEFAULT,
      hoursBeforeChefStart: 12,
    });
    // 12 jam sebelum 08:00 WIB = 2026-12-08 20:00 WIB = 2026-12-08T13:00:00Z
    expect(lunchDeadline.toISOString()).toBe('2026-12-08T13:00:00.000Z');

    const dinnerDeadline = sessionDeadlineUtc({
      weekStart,
      dayOfWeek: 3,
      mealSlot: 'DINNER',
      windows: MEAL_SLOT_WINDOWS_DEFAULT,
      hoursBeforeChefStart: 12,
    });
    // 12 jam sebelum 13:00 WIB = 2026-12-09 01:00 WIB = 2026-12-08T18:00:00Z
    expect(dinnerDeadline.toISOString()).toBe('2026-12-08T18:00:00.000Z');

    expect(isPastDeadline(jakartaDateTimeToUtc('2026-12-08', '19:59'), lunchDeadline)).toBe(false);
    expect(isPastDeadline(jakartaDateTimeToUtc('2026-12-08', '20:00'), lunchDeadline)).toBe(true);
    expect(isPastDeadline(jakartaDateTimeToUtc('2026-12-08', '20:01'), lunchDeadline)).toBe(true);
  });
});
