// Pure functions for zone clustering and routing.
// Implemented in M8 (see PRD section 8).
//
// Conventions:
// - Bearing: 0° = north, clockwise, normalized to [0, 360). 360° becomes 0°.
// - Sector bounds: inclusive lower, exclusive upper
//   (e.g. 4 sectors: [0,90), [90,180), [180,270), [270,360)).
// - All functions are pure: no network, no side effects, deterministic output
//   for the same input.

export const VERSION = '0.1.0';

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;

function toRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export interface RoutingPoint {
  id: string;
  lat: number;
  lng: number;
}

export interface ClusterInput {
  depot: RoutingPoint;
  points: RoutingPoint[];
  capacity: number;
}

export interface Cluster {
  points: RoutingPoint[];
}

export interface OrderStopsInput {
  start: RoutingPoint;
  points: RoutingPoint[];
}

export interface OrderStopsResult {
  ordered: RoutingPoint[];
  totalDistanceKm: number;
}

/** Great-circle distance between two points in kilometers (haversine). */
export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.min(
    1,
    Math.max(
      0,
      Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) *
          Math.cos(toRad(lat2)) *
          Math.sin(dLon / 2) ** 2,
    ),
  );
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Toleransi (km) untuk menyerap galat floating point tepat di batas radius ongkir.
 * 1e-9 km = 1 mikron, jauh di bawah presisi yang berarti untuk pengantaran.
 */
export const DELIVERY_FEE_BOUNDARY_EPSILON_KM = 1e-9;

export interface DeliveryFeeInput {
  /** Jarak garis lurus depot → alamat dalam km (hasil haversineKm). */
  distanceKm: number;
  /** Radius gratis ongkir dalam km (setting free_delivery_radius_km). */
  freeRadiusKm: number;
  /** Tarif per km dalam rupiah bulat (setting delivery_fee_per_km). */
  feePerKm: number;
}

/**
 * Ongkir untuk SATU sesi (satu OrderDay).
 *
 * fee = ceil(max(0, jarak - radius)) * tarif per km
 *
 * - Di dalam radius (termasuk tepat di batas) => 0.
 * - Kelebihan jarak dibulatkan KE ATAS per km, jadi kelebihan 0,1 km = 1 km.
 * - Hasil selalu bilangan bulat rupiah; tidak ada perkalian float pada nominal.
 * - Jarak non-finite, radius non-finite, atau tarif <= 0 => 0. Pemanggil wajib
 *   memvalidasi koordinat lebih dulu (lihat quoteDelivery di apps/api).
 */
export function calculateDeliveryFee(input: DeliveryFeeInput): number {
  const { distanceKm, freeRadiusKm, feePerKm } = input;
  if (
    !Number.isFinite(distanceKm) ||
    !Number.isFinite(freeRadiusKm) ||
    !Number.isFinite(feePerKm)
  ) {
    return 0;
  }
  if (feePerKm <= 0) {
    return 0;
  }
  const excessKm = distanceKm - freeRadiusKm;
  if (excessKm <= DELIVERY_FEE_BOUNDARY_EPSILON_KM) {
    return 0;
  }
  // Epsilon juga dikurangkan sebelum ceil, agar galat floating point
  // (mis. 2.0000000000000018) tidak menambah 1 km secara keliru.
  return Math.ceil(excessKm - DELIVERY_FEE_BOUNDARY_EPSILON_KM) * feePerKm;
}

/**
 * Bearing from point 1 to point 2 in degrees.
 * 0° = north, clockwise, normalized to [0, 360).
 */
export function bearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaLambda = toRad(lon2 - lon1);

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  let theta = (Math.atan2(y, x) * 180) / Math.PI;
  // Normalize to [0, 360): 360° becomes 0°, negatives wrap around.
  theta = ((theta % 360) + 360) % 360;
  return theta;
}

/**
 * Sector index for a bearing.
 * Bounds are inclusive lower, exclusive upper.
 * sectorCount must be 4 or 8.
 */
export function sectorOf(bearing: number, sectorCount: 4 | 8): number {
  const step = 360 / sectorCount;
  // Normalize bearing to [0, 360) so 360 maps to sector 0.
  const b = ((bearing % 360) + 360) % 360;
  return Math.floor(b / step);
}

/**
 * Cluster points by courier capacity.
 * Points are sorted by distance from depot (tie-break by id), then filled
 * into clusters up to `capacity` each. Deterministic regardless of input order.
 */
export function clusterByCapacity(input: ClusterInput): Cluster[] {
  const { depot, points, capacity } = input;
  const cap = capacity < 1 ? 1 : capacity;

  if (points.length === 0) {
    return [];
  }

  const sorted = [...points].sort((a, b) => {
    const da = haversineKm(depot.lat, depot.lng, a.lat, a.lng);
    const db = haversineKm(depot.lat, depot.lng, b.lat, b.lng);
    if (da !== db) {
      return da - db;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const clusters: Cluster[] = [];
  let current: RoutingPoint[] = [];

  for (const point of sorted) {
    if (current.length >= cap) {
      clusters.push({ points: current });
      current = [point];
    } else {
      current.push(point);
    }
  }

  if (current.length > 0) {
    clusters.push({ points: current });
  }

  return clusters;
}

/**
 * Order stops by nearest-neighbor from a start point.
 * Returns the ordered list and total distance in km.
 * Deterministic (tie-break by id).
 */
export function orderStops(input: OrderStopsInput): OrderStopsResult {
  const { start, points } = input;
  const ordered: RoutingPoint[] = [];
  let remaining = [...points];
  let current = start;
  let totalDistance = 0;

  while (remaining.length > 0) {
    let nearestIdx = 0;
    let nearestDist = haversineKm(
      current.lat,
      current.lng,
      remaining[0].lat,
      remaining[0].lng,
    );

    for (let i = 1; i < remaining.length; i++) {
      const d = haversineKm(
        current.lat,
        current.lng,
        remaining[i].lat,
        remaining[i].lng,
      );
      if (
        d < nearestDist ||
        (d === nearestDist && remaining[i].id < remaining[nearestIdx].id)
      ) {
        nearestDist = d;
        nearestIdx = i;
      }
    }

    ordered.push(remaining[nearestIdx]);
    totalDistance += nearestDist;
    current = remaining[nearestIdx];
    remaining.splice(nearestIdx, 1);
  }

  return { ordered, totalDistanceKm: totalDistance };
}

// Route option strategies (PRD section 8, options A-D) and polyline helpers.
export * from './polyline';
export * from './route-strategies';
export * from './route-options';