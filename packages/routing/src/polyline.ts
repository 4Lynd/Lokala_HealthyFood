// Encoded polyline (Google algorithm, precision 1e5). Pure, no network.

export interface LatLng {
  lat: number;
  lng: number;
}

const PRECISION = 1e5;

function encodeValue(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
}

/** Encode a list of coordinates into an encoded polyline string. */
export function encodePolyline(points: LatLng[]): string {
  let prevLat = 0;
  let prevLng = 0;
  let out = '';
  for (const p of points) {
    const lat = Math.round(p.lat * PRECISION);
    const lng = Math.round(p.lng * PRECISION);
    out += encodeValue(lat - prevLat) + encodeValue(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

/** Decode an encoded polyline string. Invalid/truncated input yields the points decoded so far. */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  const readValue = (): number | null => {
    let result = 0;
    let shift = 0;
    while (index < encoded.length) {
      const b = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) {
        return result & 1 ? ~(result >> 1) : result >> 1;
      }
    }
    return null;
  };

  while (index < encoded.length) {
    const dLat = readValue();
    const dLng = readValue();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    points.push({ lat: lat / PRECISION, lng: lng / PRECISION });
  }
  return points;
}

/**
 * Merge several encoded polylines (e.g. one per waypoint chunk) into one.
 * A point identical to the previous one (the shared chunk joint) is not duplicated.
 */
export function mergePolylines(encodedList: string[]): string {
  const merged: LatLng[] = [];
  for (const encoded of encodedList) {
    for (const p of decodePolyline(encoded)) {
      const last = merged[merged.length - 1];
      if (last && last.lat === p.lat && last.lng === p.lng) continue;
      merged.push(p);
    }
  }
  return encodePolyline(merged);
}
