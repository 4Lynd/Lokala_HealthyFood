import { describe, expect, it } from 'vitest';
import type { CourierDeliverySession } from '@lokala/shared';
import {
  formatSlotLabel,
  formatSlotWindow,
  getOrderDayBadgeProps,
  getSessionBadgeProps,
} from './courier-deliveries';

function makeSession(
  overrides: Partial<CourierDeliverySession> = {},
): CourierDeliverySession {
  return {
    slot: 'LUNCH',
    window: { courierStart: '10:00', courierEnd: '12:00' },
    canStartTrip: false,
    trip: null,
    totalStops: 2,
    totalBoxes: 4,
    readyCount: 2,
    items: [],
    ...overrides,
  };
}

describe('courier-deliveries helpers', () => {
  it('memformat label sesi dan jendela waktu WIB', () => {
    expect(formatSlotLabel('LUNCH')).toBe('Makan Siang');
    expect(formatSlotLabel('DINNER')).toBe('Makan Malam');
    expect(formatSlotWindow({ courierStart: '10:00', courierEnd: '12:00' })).toBe(
      '10:00–12:00 WIB',
    );
  });

  it('menentukan badge sesi sesuai status trip dan canStartTrip dari server', () => {
    expect(getSessionBadgeProps(makeSession({ canStartTrip: true })).tone).toBe('success');
    expect(getSessionBadgeProps(makeSession({ totalStops: 0, readyCount: 0 })).tone).toBe(
      'neutral',
    );
    expect(
      getSessionBadgeProps(makeSession({ trip: { id: 't1', status: 'SCHEDULED', selectedRoute: null } }))
        .label,
    ).toBe('Pilih Rute');
    expect(
      getSessionBadgeProps(makeSession({ trip: { id: 't1', status: 'IN_PROGRESS', selectedRoute: 'A' } }))
        .tone,
    ).toBe('accent');
    expect(
      getSessionBadgeProps(makeSession({ trip: { id: 't1', status: 'COMPLETED', selectedRoute: 'A' } }))
        .label,
    ).toBe('Trip Selesai');
  });

  it('memetakan badge status OrderDay dengan ikon + teks', () => {
    expect(getOrderDayBadgeProps('READY').tone).toBe('success');
    expect(getOrderDayBadgeProps('FAILED').tone).toBe('error');
    expect(getOrderDayBadgeProps('OUT_FOR_DELIVERY').tone).toBe('accent');
  });
});
