// Pure builder of route option seeds A-D from the stops of one trip.
// The provider layer (apps/api/src/lib/routes) turns each seed into distance,
// duration and polyline; this file only decides order and strategy.
import { type RoutingPoint } from './index';
import {
  farthestFirstOrder,
  nearestFirstOrder,
  sectorSweepOrder,
  twoOptImprove,
} from './route-strategies';

export type RouteOptionName = 'A' | 'B' | 'C' | 'D';
export type RoutePreference = 'SHORTEST' | 'FASTEST';
export type RouteStrategy =
  | 'NEAREST_FIRST'
  | 'PROVIDER_OPTIMIZED'
  | 'SECTOR_SWEEP'
  | 'FARTHEST_FIRST_AVOID_TOLLS';

export interface RouteOptionSeed {
  option: RouteOptionName;
  strategy: RouteStrategy;
  /** Stop ids in the seed order (also the fallback order when the provider fails). */
  order: string[];
  preference: RoutePreference;
  avoidTollsAndHighways: boolean;
  /** True when the provider may re-order the stops itself (option B). */
  optimizeOrder: boolean;
}

export interface BuildRouteOptionSeedsInput {
  origin: RoutingPoint;
  stops: RoutingPoint[];
  sectorCount?: 4 | 8;
}

/**
 * Seeds for the four options:
 * - A: nearest first, shortest distance, no traffic.
 * - B: provider-optimized order with traffic (seed = nearest-first + 2-opt as fallback order).
 * - C: sector sweep, clockwise from north.
 * - D: farthest first, avoiding tolls and highways.
 * With fewer than 3 stops the orders can coincide (only 0-2 permutations exist);
 * the strategy and provider parameters still differ.
 */
export function buildRouteOptionSeeds(input: BuildRouteOptionSeedsInput): RouteOptionSeed[] {
  const { origin, stops, sectorCount = 8 } = input;
  const ids = (points: RoutingPoint[]): string[] => points.map((p) => p.id);

  const nearest = nearestFirstOrder(origin, stops);

  return [
    {
      option: 'A',
      strategy: 'NEAREST_FIRST',
      order: ids(nearest),
      preference: 'SHORTEST',
      avoidTollsAndHighways: false,
      optimizeOrder: false,
    },
    {
      option: 'B',
      strategy: 'PROVIDER_OPTIMIZED',
      order: ids(twoOptImprove(origin, nearest)),
      preference: 'FASTEST',
      avoidTollsAndHighways: false,
      optimizeOrder: true,
    },
    {
      option: 'C',
      strategy: 'SECTOR_SWEEP',
      order: ids(sectorSweepOrder(origin, stops, sectorCount)),
      preference: 'SHORTEST',
      avoidTollsAndHighways: false,
      optimizeOrder: false,
    },
    {
      option: 'D',
      strategy: 'FARTHEST_FIRST_AVOID_TOLLS',
      order: ids(farthestFirstOrder(origin, stops)),
      preference: 'SHORTEST',
      avoidTollsAndHighways: true,
      optimizeOrder: false,
    },
  ];
}
