import { describe, it, expect } from 'vitest';
import { type RoutingPoint } from './index';
import { decodePolyline, encodePolyline, mergePolylines } from './polyline';
import {
  farthestFirstOrder,
  nearestFirstOrder,
  pathDistanceKm,
  sectorSweepOrder,
  twoOptImprove,
} from './route-strategies';
import { buildRouteOptionSeeds } from './route-options';

const ORIGIN: RoutingPoint = { id: 'depot', lat: 0, lng: 0 };

// Titik tersebar di berbagai arah dan jarak dari depot.
const STOPS: RoutingPoint[] = [
  { id: 's1', lat: 0, lng: 1 },
  { id: 's2', lat: 1, lng: 0.2 },
  { id: 's3', lat: 0.1, lng: -1.5 },
  { id: 's4', lat: -0.9, lng: -0.2 },
  { id: 's5', lat: 0.6, lng: 2.4 },
  { id: 's6', lat: -0.7, lng: -2.5 },
];

function ids(points: RoutingPoint[]): string[] {
  return points.map((p) => p.id);
}

describe('polyline', () => {
  it('encode lalu decode mengembalikan titik (presisi 1e5)', () => {
    const points = [
      { lat: -7.5666, lng: 110.8167 },
      { lat: -7.57, lng: 110.82 },
      { lat: -7.6, lng: 110.9 },
    ];
    const decoded = decodePolyline(encodePolyline(points));
    expect(decoded).toEqual(points);
  });

  it('cocok dengan contoh resmi Google', () => {
    const points = [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ];
    expect(encodePolyline(points)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  });

  it('daftar kosong dan string kosong aman', () => {
    expect(encodePolyline([])).toBe('');
    expect(decodePolyline('')).toEqual([]);
  });

  it('mergePolylines tidak menggandakan titik sambungan', () => {
    const a = encodePolyline([
      { lat: 1, lng: 1 },
      { lat: 2, lng: 2 },
    ]);
    const b = encodePolyline([
      { lat: 2, lng: 2 },
      { lat: 3, lng: 3 },
    ]);
    expect(decodePolyline(mergePolylines([a, b]))).toEqual([
      { lat: 1, lng: 1 },
      { lat: 2, lng: 2 },
      { lat: 3, lng: 3 },
    ]);
  });
});

describe('route strategies', () => {
  it('nol dan satu titik', () => {
    expect(nearestFirstOrder(ORIGIN, [])).toEqual([]);
    expect(sectorSweepOrder(ORIGIN, [], 8)).toEqual([]);
    expect(farthestFirstOrder(ORIGIN, [])).toEqual([]);
    const one = [STOPS[0]];
    expect(ids(nearestFirstOrder(ORIGIN, one))).toEqual(['s1']);
    expect(ids(farthestFirstOrder(ORIGIN, one))).toEqual(['s1']);
    expect(ids(sectorSweepOrder(ORIGIN, one, 4))).toEqual(['s1']);
    expect(ids(twoOptImprove(ORIGIN, one))).toEqual(['s1']);
  });

  it('farthest first mengurutkan jarak menurun dari depot', () => {
    expect(ids(farthestFirstOrder(ORIGIN, STOPS))).toEqual(['s6', 's5', 's3', 's2', 's1', 's4']);
  });

  it('sector sweep: searah jarum jam dari utara, dalam sektor terdekat dulu', () => {
    // 8 sektor: s2 (utara, ~11 derajat) sektor 0; s1 (timur) sektor 2; s5 (timur laut jauh, ~14 derajat dari timur)
    // bearing s5 = ~76 derajat => sektor 1; s4 (selatan) sektor 4; s6 (barat daya) sektor 5; s3 (barat) sektor 6.
    expect(ids(sectorSweepOrder(ORIGIN, STOPS, 8))).toEqual(['s2', 's5', 's1', 's4', 's6', 's3']);
  });

  it('titik tepat di batas sektor masuk sektor berikutnya (utara 0 derajat vs 45 derajat)', () => {
    const north: RoutingPoint = { id: 'n', lat: 1, lng: 0 };
    const east: RoutingPoint = { id: 'e', lat: 0, lng: 1 };
    // Timur = 90 derajat = batas bawah sektor 2 (8 sektor) dan sektor 1 (4 sektor).
    expect(ids(sectorSweepOrder(ORIGIN, [east, north], 4))).toEqual(['n', 'e']);
  });

  it('depot sama dengan titik: jarak 0 tetap berurutan stabil', () => {
    const same: RoutingPoint = { id: 'same', lat: 0, lng: 0 };
    const order = nearestFirstOrder(ORIGIN, [STOPS[0], same]);
    expect(ids(order)).toEqual(['same', 's1']);
    expect(ids(farthestFirstOrder(ORIGIN, [same, STOPS[0]]))).toEqual(['s1', 'same']);
  });

  it('twoOptImprove tidak pernah memperpanjang jalur', () => {
    const nearest = nearestFirstOrder(ORIGIN, STOPS);
    const improved = twoOptImprove(ORIGIN, nearest);
    expect(pathDistanceKm(ORIGIN, improved)).toBeLessThanOrEqual(pathDistanceKm(ORIGIN, nearest));
    expect([...ids(improved)].sort()).toEqual([...ids(nearest)].sort());
  });
});

describe('buildRouteOptionSeeds (opsi A-D)', () => {
  it('menghasilkan empat opsi dengan strategi dan parameter berbeda', () => {
    const seeds = buildRouteOptionSeeds({ origin: ORIGIN, stops: STOPS });
    expect(seeds.map((s) => s.option)).toEqual(['A', 'B', 'C', 'D']);
    expect(new Set(seeds.map((s) => s.strategy)).size).toBe(4);
    const b = seeds[1];
    expect(b?.optimizeOrder).toBe(true);
    expect(b?.preference).toBe('FASTEST');
    expect(seeds[3]?.avoidTollsAndHighways).toBe(true);
  });

  it('urutan A, C, dan D benar-benar berbeda pada fixture 6 titik, dan memuat semua stop', () => {
    const seeds = buildRouteOptionSeeds({ origin: ORIGIN, stops: STOPS });
    const orders = seeds.map((s) => s.order.join('>'));
    const a = orders[0];
    const c = orders[2];
    const d = orders[3];
    expect(orders[1]).not.toBe(a);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
    expect(c).not.toBe(d);
    for (const s of seeds) {
      expect([...s.order].sort()).toEqual(['s1', 's2', 's3', 's4', 's5', 's6']);
    }
  });

  it('deterministik: input sama (atau urutan input berbeda) menghasilkan seed sama', () => {
    const first = buildRouteOptionSeeds({ origin: ORIGIN, stops: STOPS });
    const second = buildRouteOptionSeeds({ origin: ORIGIN, stops: [...STOPS].reverse() });
    expect(second).toEqual(first);
  });

  it('nol dan satu stop', () => {
    const none = buildRouteOptionSeeds({ origin: ORIGIN, stops: [] });
    expect(none.map((s) => s.order)).toEqual([[], [], [], []]);
    const one = buildRouteOptionSeeds({ origin: ORIGIN, stops: [STOPS[0]] });
    expect(one.map((s) => s.order.join())).toEqual(['s1', 's1', 's1', 's1']);
  });
});
