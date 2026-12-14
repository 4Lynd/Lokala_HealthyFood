import type { CourierDeliveryItem } from '@lokala/shared';

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

const DEFAULT_SURAKARTA_REGION: MapRegion = {
  latitude: -7.5755,
  longitude: 110.8243,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

/** Decode Google Encoded Polyline (presisi 1e5) menjadi daftar titik koordinat. */
export function decodePolyline(encoded: string | null | undefined): LatLngPoint[] {
  if (!encoded) return [];
  const points: LatLngPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    if (index >= encoded.length) break;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }

  return points;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) {
    return `${minutes} menit`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours} jam` : `${hours} jam ${rem} mnt`;
}

export function computeMapRegion(points: LatLngPoint[]): MapRegion {
  if (points.length === 0) {
    return DEFAULT_SURAKARTA_REGION;
  }
  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLng = points[0].longitude;
  let maxLng = points[0].longitude;

  for (const p of points) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  const latDelta = Math.max(0.02, (maxLat - minLat) * 1.4);
  const lngDelta = Math.max(0.02, (maxLng - minLng) * 1.4);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: latDelta,
    longitudeDelta: lngDelta,
  };
}

export interface OrderedStopSummary {
  stopId: string;
  orderNumber: number;
  customerName: string;
  coordinate: LatLngPoint | null;
}

export function resolveOrderedStops(
  stopIds: string[],
  items: CourierDeliveryItem[],
): OrderedStopSummary[] {
  const byStopId = new Map<string, CourierDeliveryItem>();
  for (const item of items) {
    if (item.stopId) {
      byStopId.set(item.stopId, item);
    }
  }

  return stopIds.map((stopId, idx) => {
    const matched = byStopId.get(stopId);
    return {
      stopId,
      orderNumber: idx + 1,
      customerName: matched?.customerName ?? `Stop ${idx + 1}`,
      coordinate: matched?.address
        ? {
            latitude: matched.address.latitude,
            longitude: matched.address.longitude,
          }
        : null,
    };
  });
}
