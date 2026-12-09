// Routes provider contract (PRD section 8). No network in this file.
import type { RoutePreference, RoutingPoint } from '@lokala/routing';

export interface ComputeRouteRequest {
  /** Start point (depot or the courier's start). The route does NOT return to it. */
  origin: RoutingPoint;
  /**
   * Stops in the desired visiting order. The last stop is the destination.
   * When `optimizeOrder` is true the provider may re-order every stop except the last one.
   */
  stops: RoutingPoint[];
  preference: RoutePreference;
  avoidTollsAndHighways: boolean;
  optimizeOrder: boolean;
}

export interface ComputedRoute {
  /** Stop ids in the order they are visited (same set as the request). */
  orderedStopIds: string[];
  distanceMeters: number;
  durationSeconds: number;
  /** Encoded polyline, or null when the provider gave none. */
  polyline: string | null;
  /** True when the numbers come from the haversine fallback, not a real routing engine. */
  estimated: boolean;
}

export interface RoutesProvider {
  computeRoute(request: ComputeRouteRequest): Promise<ComputedRoute>;
}
