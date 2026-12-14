import { describe, expect, it, vi } from 'vitest';
import type { CourierDeliveryItem } from '@lokala/shared';
import {
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  canCompleteTrip,
  getStopBadgeProps,
  summarizeTripStops,
} from './stop-helpers';

vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: {} } },
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

function makeItem(
  stopStatus: CourierDeliveryItem['stopStatus'],
  quantity = 1,
): CourierDeliveryItem {
  return {
    orderDayId: 'od-1',
    orderId: 'o-1',
    status: 'OUT_FOR_DELIVERY',
    quantity,
    customerName: 'Pelanggan',
    customerPhone: null,
    address: null,
    orderNote: null,
    stopId: 'stop-1',
    stopStatus,
    stopOrder: 1,
    failedReason: null,
    hasProofPhoto: stopStatus === 'DELIVERED',
  };
}

describe('stop-helpers', () => {
  it('membuat tautan Google Maps directions dan panggilan telepon', () => {
    expect(buildGoogleMapsDirectionsUrl(-7.5755, 110.8243)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-7.5755,110.8243',
    );
    expect(buildPhoneCallUrl('0812-3456-7890')).toBe('tel:081234567890');
  });

  it('menghitung kelayakan Selesaikan Trip dan ringkasan stop', () => {
    const mixed = [makeItem('DELIVERED', 2), makeItem('PENDING', 1)];
    expect(canCompleteTrip('IN_PROGRESS', mixed)).toBe(false);

    const allFinal = [makeItem('DELIVERED', 2), makeItem('FAILED', 3)];
    expect(canCompleteTrip('IN_PROGRESS', allFinal)).toBe(true);
    expect(canCompleteTrip('COMPLETED', allFinal)).toBe(false);

    expect(summarizeTripStops(allFinal)).toEqual({
      total: 2,
      delivered: 1,
      failed: 1,
      pending: 0,
      totalBoxes: 5,
    });
  });

  it('memetakan badge status stop dengan ikon + teks', () => {
    expect(getStopBadgeProps('DELIVERED').tone).toBe('success');
    expect(getStopBadgeProps('FAILED').tone).toBe('error');
    expect(getStopBadgeProps('PENDING').tone).toBe('warning');
  });
});
