// Google Routes API adapter (computeRoutes).
// Source for limits/fields: https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes
// (read 2026-12-09): up to 25 intermediate waypoints per request.
// The API key is read only from the server environment and never sent to clients or logged.
import { z } from 'zod';
import type { RoutingPoint } from '@lokala/routing';
import type { ComputeRouteRequest, ComputedRoute, RoutesProvider } from './types';

export const GOOGLE_ROUTES_ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';

export const GOOGLE_ROUTES_FIELD_MASK = [
  'routes.distanceMeters',
  'routes.duration',
  'routes.polyline.encodedPolyline',
  'routes.optimizedIntermediateWaypointIndex',
].join(',');

const GOOGLE_TIMEOUT_MS = 10_000;

interface GoogleWaypoint {
  location: { latLng: { latitude: number; longitude: number } };
}

export interface GoogleComputeRoutesBody {
  origin: GoogleWaypoint;
  destination: GoogleWaypoint;
  intermediates: GoogleWaypoint[];
  travelMode: 'DRIVE';
  routingPreference: 'TRAFFIC_AWARE_OPTIMAL' | 'TRAFFIC_UNAWARE';
  routeModifiers: { avoidTolls: boolean; avoidHighways: boolean };
  optimizeWaypointOrder: boolean;
}

function waypoint(p: RoutingPoint): GoogleWaypoint {
  return { location: { latLng: { latitude: p.lat, longitude: p.lng } } };
}

/** Pure: build the request body. Needs at least one stop (the destination). */
export function buildGoogleRequestBody(request: ComputeRouteRequest): GoogleComputeRoutesBody {
  const destination = request.stops[request.stops.length - 1];
  if (!destination) {
    throw new Error('Minimal satu stop diperlukan untuk menghitung rute');
  }
  const intermediates = request.stops.slice(0, -1);
  return {
    origin: waypoint(request.origin),
    destination: waypoint(destination),
    intermediates: intermediates.map(waypoint),
    travelMode: 'DRIVE',
    routingPreference: request.preference === 'FASTEST' ? 'TRAFFIC_AWARE_OPTIMAL' : 'TRAFFIC_UNAWARE',
    routeModifiers: {
      avoidTolls: request.avoidTollsAndHighways,
      avoidHighways: request.avoidTollsAndHighways,
    },
    optimizeWaypointOrder: request.optimizeOrder && intermediates.length > 1,
  };
}

const GoogleResponseSchema = z.object({
  routes: z
    .array(
      z.object({
        distanceMeters: z.number().int().nonnegative().optional(),
        duration: z.string().regex(/^\d+(\.\d+)?s$/),
        polyline: z.object({ encodedPolyline: z.string() }).optional(),
        optimizedIntermediateWaypointIndex: z.array(z.number().int().nonnegative()).optional(),
      }),
    )
    .min(1),
});

/** Pure: turn a Google response into a ComputedRoute. Throws on a malformed response. */
export function parseGoogleResponse(json: unknown, request: ComputeRouteRequest): ComputedRoute {
  const parsed = GoogleResponseSchema.parse(json);
  const route = parsed.routes[0];
  if (!route) {
    throw new Error('Respons Routes API tanpa rute');
  }

  const intermediates = request.stops.slice(0, -1);
  const destination = request.stops[request.stops.length - 1];
  if (!destination) {
    throw new Error('Minimal satu stop diperlukan untuk membaca rute');
  }

  let orderedIntermediates = intermediates;
  const indexes = route.optimizedIntermediateWaypointIndex;
  if (indexes && indexes.length > 0) {
    if (indexes.length !== intermediates.length) {
      throw new Error('Urutan waypoint hasil optimasi tidak lengkap');
    }
    const reordered: RoutingPoint[] = [];
    for (const i of indexes) {
      const p = intermediates[i];
      if (!p) throw new Error('Indeks waypoint hasil optimasi di luar jangkauan');
      reordered.push(p);
    }
    orderedIntermediates = reordered;
  }

  return {
    orderedStopIds: [...orderedIntermediates, destination].map((p) => p.id),
    distanceMeters: route.distanceMeters ?? 0,
    durationSeconds: Math.round(Number.parseFloat(route.duration)),
    polyline: route.polyline?.encodedPolyline ?? null,
    estimated: false,
  };
}

export class GoogleRoutesProvider implements RoutesProvider {
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(apiKey: string, fetchFn: typeof fetch = fetch) {
    if (!apiKey) {
      throw new Error('GOOGLE_ROUTES_API_KEY belum diatur');
    }
    this.apiKey = apiKey;
    this.fetchFn = fetchFn;
  }

  async computeRoute(request: ComputeRouteRequest): Promise<ComputedRoute> {
    const body = buildGoogleRequestBody(request);
    const response = await this.fetchFn(GOOGLE_ROUTES_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': GOOGLE_ROUTES_FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Do not include the response body or key: both may carry sensitive details.
      throw new Error(`Routes API gagal dengan status HTTP ${response.status}`);
    }
    return parseGoogleResponse(await response.json(), request);
  }
}
