// Build route options A-D for one trip: seeds (pure, packages/routing) + provider calls
// with chunking by the Google waypoint limit and haversine fallback.
import {
  buildRouteOptionSeeds,
  mergePolylines,
  type RouteOptionName,
  type RouteStrategy,
  type RoutingPoint,
} from '@lokala/routing';
import { computeWithFallback, type FallbackHooks } from './fallback';
import type { ComputeRouteRequest, ComputedRoute, RoutesProvider } from './types';

/**
 * Max stops per computeRoutes request: 25 intermediate waypoints + 1 destination.
 * Source: Google Routes API computeRoutes reference, "Up to 25 intermediate waypoints are
 * supported" (https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes,
 * read 2026-12-09).
 */
export const MAX_STOPS_PER_ROUTE_REQUEST = 26;

export interface RouteOptionResult extends ComputedRoute {
  option: RouteOptionName;
  strategy: RouteStrategy;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/**
 * Compute one route, splitting into consecutive chunks of at most
 * MAX_STOPS_PER_ROUTE_REQUEST stops. The last point of a chunk is the origin of the next.
 */
export async function computeRouteChunked(
  provider: RoutesProvider,
  request: ComputeRouteRequest,
  hooks: FallbackHooks = {},
): Promise<ComputedRoute> {
  if (request.stops.length <= MAX_STOPS_PER_ROUTE_REQUEST) {
    return computeWithFallback(provider, request, hooks);
  }

  const byId = new Map<string, RoutingPoint>(request.stops.map((s) => [s.id, s]));
  const orderedIds: string[] = [];
  const polylines: string[] = [];
  let distanceMeters = 0;
  let durationSeconds = 0;
  let estimated = false;
  let hasMissingPolyline = false;
  let origin = request.origin;

  for (const part of chunk(request.stops, MAX_STOPS_PER_ROUTE_REQUEST)) {
    const result = await computeWithFallback(provider, { ...request, origin, stops: part }, hooks);
    orderedIds.push(...result.orderedStopIds);
    distanceMeters += result.distanceMeters;
    durationSeconds += result.durationSeconds;
    estimated = estimated || result.estimated;
    if (result.polyline) polylines.push(result.polyline);
    else hasMissingPolyline = true;

    const lastId = result.orderedStopIds[result.orderedStopIds.length - 1];
    const last = lastId ? byId.get(lastId) : undefined;
    if (last) origin = last;
  }

  return {
    orderedStopIds: orderedIds,
    distanceMeters,
    durationSeconds,
    polyline: hasMissingPolyline || polylines.length === 0 ? null : mergePolylines(polylines),
    estimated,
  };
}

export interface BuildTripRouteOptionsInput {
  origin: RoutingPoint;
  stops: RoutingPoint[];
  sectorCount?: 4 | 8;
}

/** Four route options (A-D) for the stops of one trip. Never throws on provider failure. */
export async function buildTripRouteOptions(
  provider: RoutesProvider,
  input: BuildTripRouteOptionsInput,
  hooks: FallbackHooks = {},
): Promise<RouteOptionResult[]> {
  const byId = new Map<string, RoutingPoint>(input.stops.map((s) => [s.id, s]));
  const seeds = buildRouteOptionSeeds(input);

  return Promise.all(
    seeds.map(async (seed): Promise<RouteOptionResult> => {
      const stops: RoutingPoint[] = [];
      for (const id of seed.order) {
        const p = byId.get(id);
        if (p) stops.push(p);
      }
      const route = await computeRouteChunked(
        provider,
        {
          origin: input.origin,
          stops,
          preference: seed.preference,
          avoidTollsAndHighways: seed.avoidTollsAndHighways,
          optimizeOrder: seed.optimizeOrder,
        },
        hooks,
      );
      return { option: seed.option, strategy: seed.strategy, ...route };
    }),
  );
}
