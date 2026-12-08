import { describe, it, expect } from 'vitest';
import { quoteDelivery, type DeliveryConfig } from './delivery';

// Depot di (0, 0) supaya jarak utara–selatan mudah dihitung: 1 derajat lintang
// = 6371 * π / 180 km (radius bumi yang dipakai haversineKm).
const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;

function pointNorth(distanceKm: number): number {
  return distanceKm / KM_PER_DEG_LAT;
}

const BASE_CONFIG: DeliveryConfig = {
  depotLat: 0,
  depotLng: 0,
  freeRadiusKm: 10,
  feePerKm: 3000,
  maxRadiusKm: null,
};

describe('quoteDelivery', () => {
  it('menolak bila setting depot belum lengkap (NO_DEPOT)', () => {
    const quote = quoteDelivery({ config: null, latitude: 0, longitude: 0 });
    expect(quote.ok).toBe(false);
    if (quote.ok) throw new Error('quote seharusnya gagal');
    expect(quote.reason).toBe('NO_DEPOT');
  });

  it('menolak alamat tanpa koordinat (NO_COORDINATES)', () => {
    const quote = quoteDelivery({ config: BASE_CONFIG, latitude: null, longitude: null });
    expect(quote.ok).toBe(false);
    if (quote.ok) throw new Error('quote seharusnya gagal');
    expect(quote.reason).toBe('NO_COORDINATES');
  });

  it('menolak koordinat non-finite (NO_COORDINATES)', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: Number.NaN,
      longitude: 106.8,
    });
    expect(quote.ok).toBe(false);
    if (quote.ok) throw new Error('quote seharusnya gagal');
    expect(quote.reason).toBe('NO_COORDINATES');
  });

  it('menolak koordinat di luar rentang bumi (NO_COORDINATES)', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: 999,
      longitude: 0,
    });
    expect(quote.ok).toBe(false);
    if (quote.ok) throw new Error('quote seharusnya gagal');
    expect(quote.reason).toBe('NO_COORDINATES');
  });

  it('di dalam radius gratis => ongkir 0', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: pointNorth(5),
      longitude: 0,
    });
    expect(quote.ok).toBe(true);
    if (!quote.ok) throw new Error('quote seharusnya berhasil');
    expect(quote.distanceKm).toBeCloseTo(5, 6);
    expect(quote.fee).toBe(0);
  });

  it('tepat di batas radius gratis => ongkir 0', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: pointNorth(10),
      longitude: 0,
    });
    expect(quote.ok).toBe(true);
    if (!quote.ok) throw new Error('quote seharusnya berhasil');
    expect(quote.distanceKm).toBeCloseTo(10, 6);
    expect(quote.fee).toBe(0);
  });

  it('1 km di atas radius => tarif x 1', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: pointNorth(11),
      longitude: 0,
    });
    expect(quote.ok).toBe(true);
    if (!quote.ok) throw new Error('quote seharusnya berhasil');
    expect(quote.fee).toBe(3000);
  });

  it('radius maksimal tanpa batas (null) tidak menolak jarak jauh', () => {
    const quote = quoteDelivery({
      config: BASE_CONFIG,
      latitude: pointNorth(500),
      longitude: 0,
    });
    expect(quote.ok).toBe(true);
    if (!quote.ok) throw new Error('quote seharusnya berhasil');
    // ceil(500 - 10) = 490 km.
    expect(quote.fee).toBe(490 * 3000);
  });

  it('menolak alamat melebihi radius maksimal (OUT_OF_RANGE)', () => {
    const quote = quoteDelivery({
      config: { ...BASE_CONFIG, maxRadiusKm: 12 },
      latitude: pointNorth(15),
      longitude: 0,
    });
    expect(quote.ok).toBe(false);
    if (quote.ok) throw new Error('quote seharusnya gagal');
    expect(quote.reason).toBe('OUT_OF_RANGE');
  });

  it('alamat tepat di batas radius maksimal masih diterima', () => {
    const quote = quoteDelivery({
      config: { ...BASE_CONFIG, maxRadiusKm: 12 },
      latitude: pointNorth(12),
      longitude: 0,
    });
    expect(quote.ok).toBe(true);
    if (!quote.ok) throw new Error('quote seharusnya berhasil');
    // ceil(12 - 10) = 2 km.
    expect(quote.fee).toBe(6000);
  });
});
