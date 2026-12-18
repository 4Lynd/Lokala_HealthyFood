// Geocoding provider interface + MockGeocoding (M4).
// Source of truth: docs/PRD.md §8 (Geocoding dilakukan saat alamat disimpan,
// hasil lat/lng disimpan; user mengonfirmasi pin). Key Google hanya di sisi
// server dan diputuskan sebelum M5; development/test pakai MockGeocoding.
//
// NOTE: provider Google nyata ditunda ke M5. Di sini hanya interface +
// implementasi mock yang deterministic (koordinat Jakarta) untuk test.

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  formattedAddress?: string;
}

export interface GeocodingProvider {
  geocode(address: string): Promise<GeocodeResult>;
}

/**
 * Mock geocoding provider untuk development dan test.
 * Mengembalikan koordinat deterministik di Jakarta (dekat depot seed)
 * berdasarkan hash dari string alamat, tanpa panggilan jaringan.
 */
export class MockGeocoding implements GeocodingProvider {
  async geocode(address: string): Promise<GeocodeResult> {
    // Hash sederhana untuk koordinat deterministik per alamat.
    let hash = 0;
    for (let i = 0; i < address.length; i++) {
      hash = (hash * 31 + address.charCodeAt(i)) | 0;
    }
    const latBase = -6.2; // Jakarta pusat
    const lngBase = 106.8;
    const latOffset = ((hash % 1000) / 1000) * 0.02 - 0.01; // ±0.01 derajat
    const lngOffset = (((hash * 7) % 1000) / 1000) * 0.02 - 0.01;
    return {
      latitude: Number((latBase + latOffset).toFixed(6)),
      longitude: Number((lngBase + lngOffset).toFixed(6)),
      formattedAddress: address,
    };
  }
}

export const geocodingProvider: GeocodingProvider = new MockGeocoding();

export type ResolveCoordinatesResult =
  | {
      ok: true;
      latitude: number;
      longitude: number;
      resolvedFromFallback: boolean;
    }
  | {
      ok: false;
      message: string;
    };

/**
 * Ambil koordinat dari input pin peta; jika kosong, gunakan geocoding hanya
 * di non-produksi. Di produksi (`NODE_ENV === 'production'`), tolak agar
 * MockGeocoding tidak pernah menghasilkan koordinat tiruan.
 */
export async function resolveCoordinates(
  coords: { latitude?: number; longitude?: number },
  fallbackAddress: string,
  missingCoordsMessage = 'Titik pin lokasi pada peta wajib dipilih',
): Promise<ResolveCoordinatesResult> {
  if (coords.latitude !== undefined && coords.longitude !== undefined) {
    return {
      ok: true,
      latitude: Number(coords.latitude.toFixed(6)),
      longitude: Number(coords.longitude.toFixed(6)),
      resolvedFromFallback: false,
    };
  }

  if (process.env.NODE_ENV === 'production') {
    return {
      ok: false,
      message: missingCoordsMessage,
    };
  }

  const geocoded = await geocodingProvider.geocode(fallbackAddress);
  return {
    ok: true,
    latitude: Number(geocoded.latitude.toFixed(6)),
    longitude: Number(geocoded.longitude.toFixed(6)),
    resolvedFromFallback: true,
  };
}