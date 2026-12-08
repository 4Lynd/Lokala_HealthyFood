import { describe, it, expect } from 'vitest';
import {
  VERSION,
  haversineKm,
  bearingDeg,
  sectorOf,
  clusterByCapacity,
  orderStops,
  calculateDeliveryFee,
  DELIVERY_FEE_BOUNDARY_EPSILON_KM,
  type RoutingPoint,
} from './index';

describe('@lokala/routing', () => {
  it('module loads without error', () => {
    expect(VERSION).toBe('0.1.0');
  });

  describe('haversineKm', () => {
    it('same point => 0 km', () => {
      expect(haversineKm(-6.2, 106.8, -6.2, 106.8)).toBe(0);
    });

    it('is symmetric', () => {
      const a = haversineKm(-6.2, 106.8, -6.1, 106.9);
      const b = haversineKm(-6.1, 106.9, -6.2, 106.8);
      expect(a).toBe(b);
    });

    it('1 degree of latitude ≈ 111 km', () => {
      const d = haversineKm(0, 0, 1, 0);
      expect(d).toBeGreaterThan(110);
      expect(d).toBeLessThan(112);
    });

    it('1 degree of longitude at equator ≈ 111 km', () => {
      const d = haversineKm(0, 0, 0, 1);
      expect(d).toBeGreaterThan(110);
      expect(d).toBeLessThan(112);
    });

    it('Jakarta to Bandung is within 100-200 km', () => {
      const d = haversineKm(-6.2088, 106.8456, -6.9175, 107.6191);
      expect(d).toBeGreaterThan(100);
      expect(d).toBeLessThan(200);
    });
  });

  describe('bearingDeg', () => {
    it('north => 0°', () => {
      expect(bearingDeg(0, 0, 1, 0)).toBeCloseTo(0, 0);
    });

    it('east => 90°', () => {
      expect(bearingDeg(0, 0, 0, 1)).toBeCloseTo(90, 0);
    });

    it('south => 180°', () => {
      expect(bearingDeg(0, 0, -1, 0)).toBeCloseTo(180, 0);
    });

    it('west => 270°', () => {
      expect(bearingDeg(0, 0, 0, -1)).toBeCloseTo(270, 0);
    });

    it('result is normalized to [0, 360), never 360', () => {
      const b = bearingDeg(0, 0, 0.0001, -0.0001);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(360);
    });
  });

  describe('sectorOf', () => {
    describe('4 sectors', () => {
      it('0 => sector 0', () => {
        expect(sectorOf(0, 4)).toBe(0);
      });

      it('45 => sector 0 (inclusive lower bound)', () => {
        expect(sectorOf(45, 4)).toBe(0);
      });

      it('90 => sector 1 (exclusive upper bound of sector 0)', () => {
        expect(sectorOf(90, 4)).toBe(1);
      });

      it('180 => sector 2', () => {
        expect(sectorOf(180, 4)).toBe(2);
      });

      it('270 => sector 3', () => {
        expect(sectorOf(270, 4)).toBe(3);
      });

      it('359.99 => sector 3', () => {
        expect(sectorOf(359.99, 4)).toBe(3);
      });

      it('360 => sector 0 (wraps around)', () => {
        expect(sectorOf(360, 4)).toBe(0);
      });
    });

    describe('8 sectors', () => {
      it('0 => sector 0', () => {
        expect(sectorOf(0, 8)).toBe(0);
      });

      it('45 => sector 1', () => {
        expect(sectorOf(45, 8)).toBe(1);
      });

      it('90 => sector 2', () => {
        expect(sectorOf(90, 8)).toBe(2);
      });

      it('359.99 => sector 7', () => {
        expect(sectorOf(359.99, 8)).toBe(7);
      });

      it('360 => sector 0 (wraps around)', () => {
        expect(sectorOf(360, 8)).toBe(0);
      });
    });

  describe('clusterByCapacity', () => {
    const depot: RoutingPoint = { id: 'depot', lat: -6.2, lng: 106.8 };

    it('0 points => []', () => {
      expect(clusterByCapacity({ depot, points: [], capacity: 5 })).toEqual(
        [],
      );
    });

    it('1 point => 1 cluster with 1 point', () => {
      const pts = [{ id: 'a', lat: -6.21, lng: 106.81 }];
      const clusters = clusterByCapacity({ depot, points: pts, capacity: 5 });
      expect(clusters).toHaveLength(1);
      expect(clusters[0].points).toHaveLength(1);
      expect(clusters[0].points[0].id).toBe('a');
    });

    it('exact capacity fills one cluster', () => {
      const pts = [
        { id: 'a', lat: -6.21, lng: 106.81 },
        { id: 'b', lat: -6.22, lng: 106.82 },
        { id: 'c', lat: -6.23, lng: 106.83 },
      ];
      const clusters = clusterByCapacity({ depot, points: pts, capacity: 3 });
      expect(clusters).toHaveLength(1);
      expect(clusters[0].points.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    });

    it('more than capacity => multiple clusters', () => {
      const pts = [
        { id: 'a', lat: -6.21, lng: 106.81 },
        { id: 'b', lat: -6.22, lng: 106.82 },
        { id: 'c', lat: -6.23, lng: 106.83 },
        { id: 'd', lat: -6.24, lng: 106.84 },
      ];
      const clusters = clusterByCapacity({ depot, points: pts, capacity: 2 });
      expect(clusters).toHaveLength(2);
      expect(clusters[0].points.map((p) => p.id)).toEqual(['a', 'b']);
      expect(clusters[1].points.map((p) => p.id)).toEqual(['c', 'd']);
    });

    it('all points are accommodated exactly once', () => {
      const pts = [
        { id: 'a', lat: -6.21, lng: 106.81 },
        { id: 'b', lat: -6.22, lng: 106.82 },
        { id: 'c', lat: -6.23, lng: 106.83 },
        { id: 'd', lat: -6.24, lng: 106.84 },
        { id: 'e', lat: -6.25, lng: 106.85 },
      ];
      const clusters = clusterByCapacity({ depot, points: pts, capacity: 2 });
      const allIds = clusters.flatMap((c) => c.points.map((p) => p.id));
      expect(allIds.sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(clusters[0].points).toHaveLength(2);
      expect(clusters[1].points).toHaveLength(2);
      expect(clusters[2].points).toHaveLength(1);
    });

    it('capacity < 1 defaults to 1 point per cluster', () => {
      const pts = [
        { id: 'a', lat: -6.21, lng: 106.81 },
        { id: 'b', lat: -6.22, lng: 106.82 },
      ];
      const clusters = clusterByCapacity({ depot, points: pts, capacity: 0 });
      expect(clusters).toHaveLength(2);
    });
  });

  describe('clusterByCapacity determinism', () => {
    const depot: RoutingPoint = { id: 'depot', lat: -6.2, lng: 106.8 };
    const seed = 42;

    function seededShuffle<T>(array: T[], seedVal: number): T[] {
      const a = [...array];
      let s = seedVal;
      for (let i = a.length - 1; i > 0; i--) {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        const j = s % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }

    it('same cluster composition regardless of input order', () => {
      const base: RoutingPoint[] = [];
      for (let i = 0; i < 20; i++) {
        base.push({ id: `p${i}`, lat: -6.2 + i * 0.01, lng: 106.8 + i * 0.01 });
      }

      const clusters1 = clusterByCapacity({ depot, points: base, capacity: 5 });
      const shuffled = seededShuffle(base, seed);
      const clusters2 = clusterByCapacity({ depot, points: shuffled, capacity: 5 });

      const comp1 = clusters1
        .map((c) => c.points.map((p) => p.id).sort().join(','))
        .sort();
      const comp2 = clusters2
        .map((c) => c.points.map((p) => p.id).sort().join(','))
        .sort();
      expect(comp1).toEqual(comp2);

      const all1 = clusters1.flatMap((c) => c.points.map((p) => p.id));
      expect(all1.sort()).toEqual(base.map((p) => p.id).sort());
    });
  });

  describe('orderStops', () => {
    it('0 points => empty ordered, 0 distance', () => {
      const result = orderStops({
        start: { id: 'depot', lat: -6.2, lng: 106.8 },
        points: [],
      });
      expect(result.ordered).toEqual([]);
      expect(result.totalDistanceKm).toBe(0);
    });

    it('1 point => ordered has that point, distance from start', () => {
      const p = { id: 'a', lat: -6.21, lng: 106.81 };
      const result = orderStops({
        start: { id: 'depot', lat: -6.2, lng: 106.8 },
        points: [p],
      });
      expect(result.ordered).toEqual([p]);
      expect(result.totalDistanceKm).toBeCloseTo(
        haversineKm(-6.2, 106.8, -6.21, 106.81),
        4,
      );
    });

    it('total distance equals sum of consecutive haversine legs', () => {
      const pts = [
        { id: 'a', lat: -6.21, lng: 106.81 },
        { id: 'b', lat: -6.22, lng: 106.82 },
        { id: 'c', lat: -6.23, lng: 106.83 },
      ];
      const result = orderStops({
        start: { id: 'depot', lat: -6.2, lng: 106.8 },
        points: pts,
      });
      let expected = 0;
      let current = { id: 'depot', lat: -6.2, lng: 106.8 };
      for (const p of result.ordered) {
        expected += haversineKm(current.lat, current.lng, p.lat, p.lng);
        current = p;
      }
      expect(result.totalDistanceKm).toBeCloseTo(expected, 4);
    });

    it('nearest-neighbor picks nearest point first', () => {
      const depot = { id: 'depot', lat: 0, lng: 0 };
      const near = { id: 'near', lat: 0.001, lng: 0 };
      const far = { id: 'far', lat: 0.1, lng: 0 };
      const result = orderStops({ start: depot, points: [far, near] });
      expect(result.ordered[0].id).toBe('near');
      expect(result.ordered[1].id).toBe('far');
    });
  });

  describe('calculateDeliveryFee', () => {
    it('gratis bila jarak di dalam radius', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 5, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(0);
    });

    it('gratis tepat di batas radius', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 10, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(0);
    });

    it('kelebihan 1 km di atas radius => tarif x 1', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 11, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(3000);
    });

    it('kelebihan 0,1 km dibulatkan ke atas => tarif x 1', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 10.1, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(3000);
    });

    it('kelebihan 10,1 km dibulatkan ke atas => tarif x 11', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 20.1, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(33000);
    });

    it('radius 0 membuat seluruh jarak kena tarif', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 2.5, freeRadiusKm: 0, feePerKm: 1000 }),
      ).toBe(3000);
    });

    it('tarif 0 => ongkir 0 walau di luar radius', () => {
      expect(
        calculateDeliveryFee({ distanceKm: 50, freeRadiusKm: 10, feePerKm: 0 }),
      ).toBe(0);
    });

    it('jarak non-finite => 0 (pemanggil wajib memvalidasi koordinat)', () => {
      expect(
        calculateDeliveryFee({
          distanceKm: Number.NaN,
          freeRadiusKm: 10,
          feePerKm: 3000,
        }),
      ).toBe(0);
    });

    it('selisih sangat kecil di bawah epsilon tetap dianggap tepat di batas', () => {
      expect(
        calculateDeliveryFee({
          distanceKm: 10 + DELIVERY_FEE_BOUNDARY_EPSILON_KM / 2,
          freeRadiusKm: 10,
          feePerKm: 3000,
        }),
      ).toBe(0);
    });

    it('galat floating point di atas bilangan bulat tidak menambah 1 km', () => {
      // 12.000000000000002 - 10 = 2.0000000000000018 tetap dihitung 2 km.
      expect(
        calculateDeliveryFee({ distanceKm: 12.000000000000002, freeRadiusKm: 10, feePerKm: 3000 }),
      ).toBe(6000);
    });

    it('selalu bilangan bulat rupiah', () => {
      const fee = calculateDeliveryFee({
        distanceKm: 12.345,
        freeRadiusKm: 10,
        feePerKm: 2750,
      });
      expect(Number.isInteger(fee)).toBe(true);
      expect(fee).toBe(8250);
    });
  });
});
  });