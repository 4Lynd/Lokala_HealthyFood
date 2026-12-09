import { describe, it, expect } from 'vitest';
import { haversineKm, type RoutingPoint } from '@lokala/routing';
import {
  buildTripRouteOptions,
  computeRouteChunked,
  computeWithFallback,
  createRoutesProvider,
  GoogleRoutesProvider,
  MAX_STOPS_PER_ROUTE_REQUEST,
  MockRoutesProvider,
  type ComputeRouteRequest,
  type ComputedRoute,
  type RoutesProvider,
} from './index';
import { buildGoogleRequestBody, parseGoogleResponse } from './google-provider';

const ORIGIN: RoutingPoint = { id: 'depot', lat: 0, lng: 0 };

const STOPS: RoutingPoint[] = [
  { id: 's1', lat: 0, lng: 1 },
  { id: 's2', lat: 1, lng: 0.2 },
  { id: 's3', lat: 0.1, lng: -1.5 },
  { id: 's4', lat: -0.9, lng: -0.2 },
  { id: 's5', lat: 0.6, lng: 2.4 },
  { id: 's6', lat: -0.7, lng: -2.5 },
];

class FailingProvider implements RoutesProvider {
  calls = 0;
  async computeRoute(): Promise<ComputedRoute> {
    this.calls += 1;
    throw new Error('Kuota habis');
  }
}

class RecordingProvider implements RoutesProvider {
  readonly requests: ComputeRouteRequest[] = [];
  private readonly inner = new MockRoutesProvider();
  async computeRoute(request: ComputeRouteRequest): Promise<ComputedRoute> {
    this.requests.push(request);
    return this.inner.computeRoute(request);
  }
}

function manyStops(count: number): RoutingPoint[] {
  const out: RoutingPoint[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: `p${String(i).padStart(3, '0')}`,
      lat: ((i * 37) % 100) / 100 - 0.5,
      lng: ((i * 53) % 100) / 100 - 0.5,
    });
  }
  return out;
}

function request(overrides: Partial<ComputeRouteRequest> = {}): ComputeRouteRequest {
  return {
    origin: ORIGIN,
    stops: STOPS,
    preference: 'SHORTEST',
    avoidTollsAndHighways: false,
    optimizeOrder: false,
    ...overrides,
  };
}

describe('MockRoutesProvider', () => {
  it('deterministik dan mengikuti urutan stop bila tanpa optimasi', async () => {
    const provider = new MockRoutesProvider();
    const a = await provider.computeRoute(request());
    const b = await provider.computeRoute(request());
    expect(a).toEqual(b);
    expect(a.orderedStopIds).toEqual(STOPS.map((s) => s.id));
    expect(a.estimated).toBe(false);
    expect(a.distanceMeters).toBeGreaterThan(0);
    expect(a.polyline).toBeTruthy();
  });

  it('optimasi mempertahankan stop terakhir sebagai tujuan dan memuat semua stop', async () => {
    const provider = new MockRoutesProvider();
    const result = await provider.computeRoute(request({ optimizeOrder: true }));
    expect(result.orderedStopIds[result.orderedStopIds.length - 1]).toBe('s6');
    expect([...result.orderedStopIds].sort()).toEqual(STOPS.map((s) => s.id).sort());
  });

  it('hindari tol lebih lambat dari rute biasa untuk urutan yang sama', async () => {
    const provider = new MockRoutesProvider();
    const normal = await provider.computeRoute(request());
    const avoid = await provider.computeRoute(request({ avoidTollsAndHighways: true }));
    expect(avoid.distanceMeters).toBe(normal.distanceMeters);
    expect(avoid.durationSeconds).toBeGreaterThan(normal.durationSeconds);
  });
});

describe('computeWithFallback', () => {
  it('provider gagal -> estimasi haversine, estimated=true, semua stop tetap ada', async () => {
    const provider = new FailingProvider();
    const reasons: string[] = [];
    const result = await computeWithFallback(provider, request(), {
      onFallback: (r) => reasons.push(r),
    });
    expect(result.estimated).toBe(true);
    expect(result.orderedStopIds).toEqual(STOPS.map((s) => s.id));
    expect(reasons).toEqual(['Kuota habis']);

    let km = 0;
    let current = ORIGIN;
    for (const s of STOPS) {
      km += haversineKm(current.lat, current.lng, s.lat, s.lng);
      current = s;
    }
    expect(result.distanceMeters).toBe(Math.round(km * 1000));
  });

  it('hasil provider yang tidak lengkap ditolak dan diganti fallback', async () => {
    const broken: RoutesProvider = {
      async computeRoute() {
        return { orderedStopIds: ['s1'], distanceMeters: 10, durationSeconds: 5, polyline: null, estimated: false };
      },
    };
    const result = await computeWithFallback(broken, request());
    expect(result.estimated).toBe(true);
    expect(result.orderedStopIds.length).toBe(STOPS.length);
  });

  it('tanpa stop: tidak memanggil provider', async () => {
    const provider = new FailingProvider();
    const result = await computeWithFallback(provider, request({ stops: [] }));
    expect(provider.calls).toBe(0);
    expect(result.orderedStopIds).toEqual([]);
    expect(result.distanceMeters).toBe(0);
  });
});

describe('buildTripRouteOptions (A-D)', () => {
  it('menghasilkan empat opsi; urutan A, C, D berbeda dan B berbeda dari A', async () => {
    const options = await buildTripRouteOptions(new MockRoutesProvider(), { origin: ORIGIN, stops: STOPS });
    expect(options.map((o) => o.option)).toEqual(['A', 'B', 'C', 'D']);
    const order = (name: string): string => options.find((o) => o.option === name)?.orderedStopIds.join('>') ?? '';
    expect(new Set([order('A'), order('C'), order('D')]).size).toBe(3);
    expect(order('B')).not.toBe(order('A'));
    for (const o of options) {
      expect(o.estimated).toBe(false);
      expect(o.distanceMeters).toBeGreaterThan(0);
      expect(o.durationSeconds).toBeGreaterThan(0);
      expect(o.polyline).toBeTruthy();
      expect([...o.orderedStopIds].sort()).toEqual(STOPS.map((s) => s.id).sort());
    }
  });

  it('input sama -> hasil sama', async () => {
    const first = await buildTripRouteOptions(new MockRoutesProvider(), { origin: ORIGIN, stops: STOPS });
    const second = await buildTripRouteOptions(new MockRoutesProvider(), { origin: ORIGIN, stops: STOPS });
    expect(second).toEqual(first);
  });

  it('provider gagal -> empat opsi tetap ada, semua estimated, urutan tetap berbeda', async () => {
    const provider = new FailingProvider();
    const reasons: string[] = [];
    const options = await buildTripRouteOptions(
      provider,
      { origin: ORIGIN, stops: STOPS },
      { onFallback: (r) => reasons.push(r) },
    );
    expect(options.length).toBe(4);
    expect(options.every((o) => o.estimated)).toBe(true);
    expect(reasons.length).toBe(4);
    const order = (name: string): string => options.find((o) => o.option === name)?.orderedStopIds.join('>') ?? '';
    expect(new Set([order('A'), order('C'), order('D')]).size).toBe(3);
  });

  it('nol stop: empat opsi kosong tanpa memanggil provider', async () => {
    const provider = new FailingProvider();
    const options = await buildTripRouteOptions(provider, { origin: ORIGIN, stops: [] });
    expect(provider.calls).toBe(0);
    expect(options.length).toBe(4);
    expect(options.every((o) => o.orderedStopIds.length === 0 && o.distanceMeters === 0)).toBe(true);
  });

  it('satu stop: semua opsi berisi stop itu', async () => {
    const options = await buildTripRouteOptions(new MockRoutesProvider(), { origin: ORIGIN, stops: [STOPS[0]] });
    expect(options.map((o) => o.orderedStopIds.join())).toEqual(['s1', 's1', 's1', 's1']);
  });
});

describe('pembagian waypoint (batas 25 intermediate + 1 tujuan)', () => {
  it('batas konstanta = 26 stop per request', () => {
    expect(MAX_STOPS_PER_ROUTE_REQUEST).toBe(26);
  });

  it('tepat 26 stop: satu request per opsi', async () => {
    const provider = new RecordingProvider();
    await buildTripRouteOptions(provider, { origin: ORIGIN, stops: manyStops(26) });
    expect(provider.requests.length).toBe(4);
    expect(provider.requests.every((r) => r.stops.length === 26)).toBe(true);
  });

  it('27 stop: dua request per opsi (26 + 1)', async () => {
    const provider = new RecordingProvider();
    const options = await buildTripRouteOptions(provider, { origin: ORIGIN, stops: manyStops(27) });
    expect(provider.requests.length).toBe(8);
    expect(provider.requests.every((r) => r.stops.length <= MAX_STOPS_PER_ROUTE_REQUEST)).toBe(true);
    for (const o of options) {
      expect(o.orderedStopIds.length).toBe(27);
      expect(new Set(o.orderedStopIds).size).toBe(27);
    }
  });

  it('60 stop: tiga request per opsi, jarak dijumlahkan, semua stop tepat sekali, polyline tergabung', async () => {
    const provider = new RecordingProvider();
    const options = await buildTripRouteOptions(provider, { origin: ORIGIN, stops: manyStops(60) });
    expect(provider.requests.length).toBe(12);
    expect(provider.requests.every((r) => r.stops.length <= MAX_STOPS_PER_ROUTE_REQUEST)).toBe(true);
    for (const o of options) {
      expect(new Set(o.orderedStopIds).size).toBe(60);
      expect(o.polyline).toBeTruthy();
      expect(o.distanceMeters).toBeGreaterThan(0);
    }
  });

  it('chunk berikutnya berawal dari stop terakhir chunk sebelumnya', async () => {
    const provider = new RecordingProvider();
    const stops = manyStops(30);
    const result = await computeRouteChunked(provider, request({ stops }));
    expect(provider.requests.length).toBe(2);
    const [first, second] = provider.requests;
    expect(first?.origin.id).toBe('depot');
    expect(first?.stops.length).toBe(26);
    expect(second?.origin.id).toBe(stops[25]?.id);
    expect(second?.stops.map((s) => s.id)).toEqual(stops.slice(26).map((s) => s.id));
    expect(result.orderedStopIds).toEqual(stops.map((s) => s.id));
  });

  it('provider gagal pada data besar: tetap lengkap dan estimated', async () => {
    const options = await buildTripRouteOptions(new FailingProvider(), { origin: ORIGIN, stops: manyStops(60) });
    for (const o of options) {
      expect(o.estimated).toBe(true);
      expect(new Set(o.orderedStopIds).size).toBe(60);
    }
  });
});

describe('adapter Google (tanpa jaringan)', () => {
  it('body request: tujuan = stop terakhir, intermediates sisanya, parameter sesuai opsi', () => {
    const body = buildGoogleRequestBody(request({ preference: 'FASTEST', optimizeOrder: true }));
    expect(body.destination.location.latLng).toEqual({ latitude: -0.7, longitude: -2.5 });
    expect(body.intermediates.length).toBe(5);
    expect(body.routingPreference).toBe('TRAFFIC_AWARE_OPTIMAL');
    expect(body.optimizeWaypointOrder).toBe(true);
    expect(body.routeModifiers).toEqual({ avoidTolls: false, avoidHighways: false });

    const avoid = buildGoogleRequestBody(request({ avoidTollsAndHighways: true }));
    expect(avoid.routingPreference).toBe('TRAFFIC_UNAWARE');
    expect(avoid.optimizeWaypointOrder).toBe(false);
    expect(avoid.routeModifiers).toEqual({ avoidTolls: true, avoidHighways: true });
  });

  it('optimasi tidak diminta bila intermediate kurang dari 2', () => {
    const body = buildGoogleRequestBody(request({ optimizeOrder: true, stops: STOPS.slice(0, 2) }));
    expect(body.optimizeWaypointOrder).toBe(false);
  });

  it('request tanpa stop ditolak', () => {
    expect(() => buildGoogleRequestBody(request({ stops: [] }))).toThrow();
  });

  it('parse respons: urutan optimasi, jarak, durasi, polyline', () => {
    const result = parseGoogleResponse(
      {
        routes: [
          {
            distanceMeters: 12345,
            duration: '678s',
            polyline: { encodedPolyline: '_p~iF~ps|U' },
            optimizedIntermediateWaypointIndex: [4, 3, 2, 1, 0],
          },
        ],
      },
      request({ optimizeOrder: true }),
    );
    expect(result.orderedStopIds).toEqual(['s5', 's4', 's3', 's2', 's1', 's6']);
    expect(result.distanceMeters).toBe(12345);
    expect(result.durationSeconds).toBe(678);
    expect(result.polyline).toBe('_p~iF~ps|U');
    expect(result.estimated).toBe(false);
  });

  it('respons tanpa indeks optimasi mempertahankan urutan request', () => {
    const result = parseGoogleResponse({ routes: [{ distanceMeters: 1, duration: '2s' }] }, request());
    expect(result.orderedStopIds).toEqual(STOPS.map((s) => s.id));
    expect(result.polyline).toBeNull();
  });

  it('respons rusak atau indeks tidak lengkap melempar error (lalu fallback dipakai pemanggil)', () => {
    expect(() => parseGoogleResponse({}, request())).toThrow();
    expect(() => parseGoogleResponse({ routes: [] }, request())).toThrow();
    expect(() =>
      parseGoogleResponse(
        { routes: [{ distanceMeters: 1, duration: '2s', optimizedIntermediateWaypointIndex: [0, 1] }] },
        request({ optimizeOrder: true }),
      ),
    ).toThrow();
  });

  it('provider Google tanpa key ditolak saat dibuat', () => {
    expect(() => new GoogleRoutesProvider('')).toThrow(/GOOGLE_ROUTES_API_KEY/);
  });
});

describe('createRoutesProvider', () => {
  it('default mock', () => {
    expect(createRoutesProvider({})).toBeInstanceOf(MockRoutesProvider);
    expect(createRoutesProvider({ ROUTES_PROVIDER: 'mock' })).toBeInstanceOf(MockRoutesProvider);
  });

  it('google tanpa key melempar error, dengan key menghasilkan adapter (tanpa memanggil jaringan)', () => {
    expect(() => createRoutesProvider({ ROUTES_PROVIDER: 'google' })).toThrow(/GOOGLE_ROUTES_API_KEY/);
    expect(createRoutesProvider({ ROUTES_PROVIDER: 'google', GOOGLE_ROUTES_API_KEY: 'dummy' })).toBeInstanceOf(
      GoogleRoutesProvider,
    );
  });

  it('nilai tidak dikenal ditolak', () => {
    expect(() => createRoutesProvider({ ROUTES_PROVIDER: 'osrm' })).toThrow(/osrm/);
  });
});
