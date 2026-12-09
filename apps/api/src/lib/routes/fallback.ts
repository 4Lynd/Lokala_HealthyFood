// Fallback when the routes provider fails or returns an unusable result:
// straight-line (haversine) distance + nearest-neighbor order, marked estimated=true.
import {
  encodePolyline,
  haversineKm,
  type RoutingPoint,
} from '@lokala/routing';
import { optimizeIntermediates } from './mock-provider';
import type { ComputeRouteRequest, ComputedRoute, RoutesProvider } from './types';

/** [ASUMSI] Average courier speed used only for the fallback duration estimate. */
export const FALLBACK_SPEED_KMH = 25;

export function haversineFallbackRoute(request: ComputeRouteRequest): ComputedRoute {
  const ordered: RoutingPoint[] = request.optimizeOrder
    ? optimizeIntermediates(request.origin, request.stops)
    : [...request.stops];

  let km = 0;
  let current = request.origin;
  for (const p of ordered) {
    km += haversineKm(current.lat, current.lng, p.lat, p.lng);
    current = p;
  }
  const distanceMeters = Math.round(km * 1000);
  return {
    orderedStopIds: ordered.map((p) => p.id),
    distanceMeters,
    durationSeconds: Math.round(distanceMeters / (FALLBACK_SPEED_KMH / 3.6)),
    polyline: encodePolyline([request.origin, ...ordered]),
    estimated: true,
  };
}

function isUsable(route: ComputedRoute, request: ComputeRouteRequest): boolean {
  if (!Number.isFinite(route.distanceMeters) || !Number.isFinite(route.durationSeconds)) return false;
  if (route.distanceMeters < 0 || route.durationSeconds < 0) return false;
  const expected = request.stops.map((s) => s.id).sort();
  const actual = [...route.orderedStopIds].sort();
  return expected.length === actual.length && expected.every((id, i) => id === actual[i]);
}

export interface FallbackHooks {
  /** Called with a short message (no key, no coordinates) when the fallback is used. */
  onFallback?: (reason: string) => void;
}

/** Ask the provider; on error or unusable result return the haversine estimate instead. */
export async function computeWithFallback(
  provider: RoutesProvider,
  request: ComputeRouteRequest,
  hooks: FallbackHooks = {},
): Promise<ComputedRoute> {
  if (request.stops.length === 0) {
    return { orderedStopIds: [], distanceMeters: 0, durationSeconds: 0, polyline: null, estimated: false };
  }
  try {
    const route = await provider.computeRoute(request);
    if (isUsable(route, request)) {
      return route;
    }
    hooks.onFallback?.('Hasil provider rute tidak valid');
  } catch (err) {
    hooks.onFallback?.(err instanceof Error ? err.message : 'Provider rute gagal');
  }
  return haversineFallbackRoute(request);
}
