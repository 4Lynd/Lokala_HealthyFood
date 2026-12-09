// Pure stop-ordering strategies used to seed route options A-D (PRD section 8).
// No network; deterministic (ties are broken by id).
import {
  bearingDeg,
  haversineKm,
  orderStops,
  sectorOf,
  type RoutingPoint,
} from './index';

function compareId(a: RoutingPoint, b: RoutingPoint): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Total open-path distance in km: origin -> p1 -> p2 -> ... (no return leg). */
export function pathDistanceKm(origin: RoutingPoint, ordered: RoutingPoint[]): number {
  let total = 0;
  let current = origin;
  for (const p of ordered) {
    total += haversineKm(current.lat, current.lng, p.lat, p.lng);
    current = p;
  }
  return total;
}

/** Nearest stop first (nearest-neighbor chain from the origin). */
export function nearestFirstOrder(origin: RoutingPoint, points: RoutingPoint[]): RoutingPoint[] {
  return orderStops({ start: origin, points }).ordered;
}

/** Farthest stop from the origin first, then decreasing distance. */
export function farthestFirstOrder(origin: RoutingPoint, points: RoutingPoint[]): RoutingPoint[] {
  return [...points].sort((a, b) => {
    const da = haversineKm(origin.lat, origin.lng, a.lat, a.lng);
    const db = haversineKm(origin.lat, origin.lng, b.lat, b.lng);
    if (da !== db) return db - da;
    return compareId(a, b);
  });
}

/**
 * Sweep order: sectors clockwise starting at north (sector 0), and inside a
 * sector nearest to the origin first.
 */
export function sectorSweepOrder(
  origin: RoutingPoint,
  points: RoutingPoint[],
  sectorCount: 4 | 8,
): RoutingPoint[] {
  const keyed = points.map((p) => ({
    p,
    sector: sectorOf(bearingDeg(origin.lat, origin.lng, p.lat, p.lng), sectorCount),
    dist: haversineKm(origin.lat, origin.lng, p.lat, p.lng),
  }));
  keyed.sort((a, b) => {
    if (a.sector !== b.sector) return a.sector - b.sector;
    if (a.dist !== b.dist) return a.dist - b.dist;
    return compareId(a.p, b.p);
  });
  return keyed.map((k) => k.p);
}

/**
 * 2-opt improvement of an open path whose start (origin) is fixed.
 * Reverses segments while that shortens the total distance. Deterministic.
 */
export function twoOptImprove(origin: RoutingPoint, ordered: RoutingPoint[]): RoutingPoint[] {
  const best = [...ordered];
  const n = best.length;
  if (n < 3) return best;

  let improved = true;
  let guard = 0;
  while (improved && guard < 1000) {
    improved = false;
    guard += 1;
    let bestLen = pathDistanceKm(origin, best);
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, j + 1).reverse(),
          ...best.slice(j + 1),
        ];
        const len = pathDistanceKm(origin, candidate);
        if (len < bestLen - 1e-9) {
          best.splice(0, n, ...candidate);
          bestLen = len;
          improved = true;
        }
      }
    }
  }
  return best;
}
