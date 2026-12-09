// Deterministic routes provider for development and tests. No network.
import {
  encodePolyline,
  haversineKm,
  nearestFirstOrder,
  twoOptImprove,
  type RoutingPoint,
} from '@lokala/routing';
import type { ComputeRouteRequest, ComputedRoute, RoutesProvider } from './types';

/** Roads are longer than a straight line; fixed factor keeps the mock deterministic. */
const MOCK_ROAD_FACTOR = 1.2;

const MOCK_SPEED_KMH = {
  SHORTEST: 25,
  FASTEST: 30,
  AVOID: 20,
} as const;

/** Re-order every stop except the last (the destination), like Google's optimizeWaypointOrder. */
export function optimizeIntermediates(origin: RoutingPoint, stops: RoutingPoint[]): RoutingPoint[] {
  if (stops.length < 3) return [...stops];
  const destination = stops[stops.length - 1];
  const intermediates = stops.slice(0, -1);
  if (!destination) return [...stops];
  const nearest = nearestFirstOrder(origin, intermediates);
  return [...twoOptImprove(origin, nearest), destination];
}

export class MockRoutesProvider implements RoutesProvider {
  async computeRoute(request: ComputeRouteRequest): Promise<ComputedRoute> {
    const ordered = request.optimizeOrder
      ? optimizeIntermediates(request.origin, request.stops)
      : [...request.stops];

    let km = 0;
    let current = request.origin;
    for (const p of ordered) {
      km += haversineKm(current.lat, current.lng, p.lat, p.lng);
      current = p;
    }
    const distanceMeters = Math.round(km * 1000 * MOCK_ROAD_FACTOR);

    const speedKmh = request.avoidTollsAndHighways
      ? MOCK_SPEED_KMH.AVOID
      : MOCK_SPEED_KMH[request.preference];
    const durationSeconds = Math.round(distanceMeters / (speedKmh / 3.6));

    return {
      orderedStopIds: ordered.map((p) => p.id),
      distanceMeters,
      durationSeconds,
      polyline: encodePolyline([request.origin, ...ordered]),
      estimated: false,
    };
  }
}
