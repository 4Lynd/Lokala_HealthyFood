import { describe, expect, it } from 'vitest';
import type { CourierDeliveryItem } from '@lokala/shared';
import {
  computeMapRegion,
  decodePolyline,
  formatDistance,
  formatDuration,
  resolveOrderedStops,
} from './route-helpers';

describe('route-helpers', () => {
  it('mendecode polyline Google presisi 1e5 dengan benar', () => {
    // Contoh klasik polyline Google: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
    const points = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(points).toHaveLength(3);
    expect(points[0]?.latitude).toBeCloseTo(38.5, 4);
    expect(points[0]?.longitude).toBeCloseTo(-120.2, 4);
    expect(points[2]?.latitude).toBeCloseTo(43.252, 4);
    expect(points[2]?.longitude).toBeCloseTo(-126.453, 4);
    expect(decodePolyline(null)).toEqual([]);
  });

  it('memformat jarak dan durasi untuk tampilan kurir', () => {
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(3450)).toBe('3.5 km');
    expect(formatDuration(45)).toBe('1 menit');
    expect(formatDuration(750)).toBe('13 menit');
    expect(formatDuration(4500)).toBe('1 jam 15 mnt');
  });

  it('menghitung region peta dan urutan stop berdasarkan stopIds', () => {
    const defaultRegion = computeMapRegion([]);
    expect(defaultRegion.latitude).toBeCloseTo(-7.5755, 3);

    const items: CourierDeliveryItem[] = [
      {
        orderDayId: 'od-1',
        orderId: 'o-1',
        status: 'READY',
        quantity: 2,
        customerName: 'Budi',
        customerPhone: '0812',
        address: {
          label: 'Rumah',
          street: 'Jl. A',
          city: 'Surakarta',
          postalCode: '57141',
          note: null,
          latitude: -7.57,
          longitude: 110.82,
        },
        orderNote: null,
        stopId: 'stop-1',
        stopStatus: 'PENDING',
        stopOrder: 1,
        failedReason: null,
        hasProofPhoto: false,
      },
    ];

    const resolved = resolveOrderedStops(['stop-1', 'stop-2'], items);
    expect(resolved).toHaveLength(2);
    expect(resolved[0]?.customerName).toBe('Budi');
    expect(resolved[0]?.orderNumber).toBe(1);
    expect(resolved[0]?.coordinate).toEqual({ latitude: -7.57, longitude: 110.82 });
    expect(resolved[1]?.customerName).toBe('Stop 2');
    expect(resolved[1]?.coordinate).toBeNull();
  });
});
