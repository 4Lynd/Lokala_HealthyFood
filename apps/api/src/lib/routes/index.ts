// Routes provider selection. ROUTES_PROVIDER=mock (default) | google.
// GOOGLE_ROUTES_API_KEY is read only here, from the server environment.
import { GoogleRoutesProvider } from './google-provider';
import { MockRoutesProvider } from './mock-provider';
import type { RoutesProvider } from './types';

export type { RoutesProvider, ComputeRouteRequest, ComputedRoute } from './types';
export { MockRoutesProvider } from './mock-provider';
export { GoogleRoutesProvider } from './google-provider';
export { computeWithFallback, haversineFallbackRoute } from './fallback';
export {
  buildTripRouteOptions,
  computeRouteChunked,
  MAX_STOPS_PER_ROUTE_REQUEST,
  type RouteOptionResult,
} from './build-options';

export function createRoutesProvider(env: Record<string, string | undefined> = process.env): RoutesProvider {
  const kind = (env.ROUTES_PROVIDER ?? 'mock').toLowerCase();
  if (kind === 'google') {
    return new GoogleRoutesProvider(env.GOOGLE_ROUTES_API_KEY ?? '');
  }
  if (kind === 'mock') {
    return new MockRoutesProvider();
  }
  throw new Error(`ROUTES_PROVIDER tidak dikenal: ${kind}`);
}
