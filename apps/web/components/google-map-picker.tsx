'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

interface GoogleMapsLatLng {
  lat: () => number;
  lng: () => number;
}

interface GoogleMapsLatLngLiteral {
  lat: number;
  lng: number;
}

interface GoogleMapClickEvent {
  latLng?: GoogleMapsLatLng | null;
}

interface GoogleMapInstance {
  setCenter: (pos: GoogleMapsLatLngLiteral) => void;
  setZoom: (zoom: number) => void;
  addListener: (eventName: string, handler: (event: GoogleMapClickEvent) => void) => void;
}

interface GoogleMarkerInstance {
  setPosition: (pos: GoogleMapsLatLngLiteral) => void;
  getPosition: () => GoogleMapsLatLng | null | undefined;
  addListener: (eventName: string, handler: () => void) => void;
}

interface GoogleGeocoderResult {
  geometry?: {
    location?: GoogleMapsLatLng;
  };
}

interface GoogleGeocoderInstance {
  geocode: (
    request: { address: string; region?: string },
    callback: (results: GoogleGeocoderResult[] | null, status: string) => void,
  ) => void;
}

interface GoogleMapsApi {
  maps?: {
    Map: new (
      container: HTMLElement,
      opts: {
        center: GoogleMapsLatLngLiteral;
        zoom: number;
        mapTypeControl?: boolean;
        streetViewControl?: boolean;
        fullscreenControl?: boolean;
      },
    ) => GoogleMapInstance;
    Marker: new (opts: {
      position: GoogleMapsLatLngLiteral;
      map: GoogleMapInstance;
      draggable?: boolean;
      title?: string;
    }) => GoogleMarkerInstance;
    Geocoder: new () => GoogleGeocoderInstance;
  };
}

declare global {
  interface Window {
    google?: GoogleMapsApi;
  }
}

export const SURAKARTA_DEFAULT_COORDS: Coordinates = {
  latitude: -7.5666,
  longitude: 110.8282,
};

let googleMapsScriptPromise: Promise<boolean> | null = null;

function loadGoogleMapsScript(browserKey: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.maps) return Promise.resolve(true);
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  googleMapsScriptPromise = new Promise<boolean>((resolvePromise) => {
    const existing = document.getElementById('lokala-google-maps-js');
    if (existing) {
      existing.addEventListener('load', () => resolvePromise(Boolean(window.google?.maps)));
      existing.addEventListener('error', () => resolvePromise(false));
      return;
    }

    const script = document.createElement('script');
    script.id = 'lokala-google-maps-js';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(browserKey)}&v=weekly&region=ID&language=id`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolvePromise(Boolean(window.google?.maps));
    script.onerror = () => resolvePromise(false);
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

/**
 * Extracts "lat, lng" from either raw coordinate text ("-7.5666, 110.8282")
 * or a Google Maps URL containing "@-7.5666,110.8282" or "q=-7.5666,110.8282".
 */
export function parseGoogleMapsCoordinates(raw: string): Coordinates | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match && match[1] && match[2]) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return {
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        };
      }
    }
  }

  return null;
}

export function buildGoogleMapsExternalUrl(coords: Coordinates): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`;
}

function buildGoogleMapsEmbedUrl(coords: Coordinates, browserKey: string): string {
  const query = `${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`;
  if (browserKey) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(browserKey)}&q=${encodeURIComponent(query)}&zoom=17&language=id`;
  }
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=17&hl=id&output=embed`;
}

export interface GoogleMapPickerProps {
  coordinates: Coordinates;
  addressSearchQuery: string;
  onChange: (next: Coordinates) => void;
}

export function GoogleMapPicker({
  coordinates,
  addressSearchQuery,
  onChange,
}: GoogleMapPickerProps) {
  const browserKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? '').trim();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<GoogleMapInstance | null>(null);
  const markerInstanceRef = useRef<GoogleMarkerInstance | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initialCoordsRef = useRef(coordinates);
  initialCoordsRef.current = coordinates;

  const [jsMapReady, setJsMapReady] = useState(false);
  const [jsMapFailed, setJsMapFailed] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    if (!browserKey) {
      setJsMapReady(false);
      return;
    }

    let cancelled = false;
    void loadGoogleMapsScript(browserKey).then((ok) => {
      if (cancelled) return;
      if (!ok || !mapContainerRef.current || !window.google?.maps) {
        setJsMapFailed(true);
        return;
      }

      const mapsApi = window.google.maps;
      const startPos = {
        lat: initialCoordsRef.current.latitude,
        lng: initialCoordsRef.current.longitude,
      };

      const map = new mapsApi.Map(mapContainerRef.current, {
        center: startPos,
        zoom: 17,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      });

      const marker = new mapsApi.Marker({
        position: startPos,
        map,
        draggable: true,
        title: 'Geser pin ke titik pengantaran',
      });

      map.addListener('click', (event) => {
        const clicked = event.latLng;
        if (!clicked) return;
        const nextCoords: Coordinates = {
          latitude: Number(clicked.lat().toFixed(6)),
          longitude: Number(clicked.lng().toFixed(6)),
        };
        marker.setPosition({ lat: nextCoords.latitude, lng: nextCoords.longitude });
        onChangeRef.current(nextCoords);
      });

      marker.addListener('dragend', () => {
        const pos = marker.getPosition();
        if (!pos) return;
        onChangeRef.current({
          latitude: Number(pos.lat().toFixed(6)),
          longitude: Number(pos.lng().toFixed(6)),
        });
      });

      mapInstanceRef.current = map;
      markerInstanceRef.current = marker;
      setJsMapReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [browserKey]);

  useEffect(() => {
    if (!jsMapReady || !mapInstanceRef.current || !markerInstanceRef.current) return;
    const pos = { lat: coordinates.latitude, lng: coordinates.longitude };
    markerInstanceRef.current.setPosition(pos);
    mapInstanceRef.current.setCenter(pos);
  }, [coordinates.latitude, coordinates.longitude, jsMapReady]);

  const handleLocateBrowserGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('Browser ini tidak mendukung deteksi lokasi GPS.');
      return;
    }
    setGeoStatus('Mengambil titik GPS perangkat...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: Coordinates = {
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
        };
        onChange(next);
        setGeoStatus('Titik peta diperbarui sesuai lokasi GPS Anda.');
      },
      () => {
        setGeoStatus('Izin lokasi ditolak atau sinyal GPS tidak tersedia. Geser/isi titik secara manual.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [onChange]);

  const handleGeocodeTypedAddress = useCallback(() => {
    const query = addressSearchQuery.trim();
    if (!query) {
      setGeoStatus('Isi jalan dan kota terlebih dahulu untuk mencari titik alamat di Google Maps.');
      return;
    }
    if (window.google?.maps?.Geocoder) {
      const geocoder = new window.google.maps.Geocoder();
      setGeoStatus('Mencari titik alamat di Google Maps...');
      geocoder.geocode({ address: query, region: 'ID' }, (results, status) => {
        const firstLocation = results?.[0]?.geometry?.location;
        if (status === 'OK' && firstLocation) {
          onChange({
            latitude: Number(firstLocation.lat().toFixed(6)),
            longitude: Number(firstLocation.lng().toFixed(6)),
          });
          setGeoStatus('Titik ditemukan. Silakan geser pin bila perlu agar tepat di depan rumah.');
        } else {
          setGeoStatus('Alamat belum ditemukan otomatis. Geser pin atau tempel titik dari Google Maps.');
        }
      });
      return;
    }
    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
      '_blank',
      'noopener,noreferrer',
    );
    setGeoStatus(
      'Google Maps dibuka di tab baru. Salin koordinat atau link titiknya lalu tempel di kolom bawah.',
    );
  }, [addressSearchQuery, onChange]);

  const nudgePin = (dLat: number, dLng: number) => {
    const nextLat = Math.max(-90, Math.min(90, Number((coordinates.latitude + dLat).toFixed(6))));
    const nextLng = Math.max(-180, Math.min(180, Number((coordinates.longitude + dLng).toFixed(6))));
    onChange({ latitude: nextLat, longitude: nextLng });
  };

  const handleApplyPastedCoords = () => {
    const parsed = parseGoogleMapsCoordinates(pasteText);
    if (!parsed) {
      setGeoStatus(
        'Format belum dikenali. Tempel koordinat (mis. -7.5666, 110.8282) atau link Google Maps yang memuat @lat,lng.',
      );
      return;
    }
    onChange(parsed);
    setPasteText('');
    setGeoStatus('Titik koordinat berhasil diterapkan dari Google Maps.');
  };

  const externalMapsUrl = buildGoogleMapsExternalUrl(coordinates);
  const showInteractiveJsMap = Boolean(browserKey) && !jsMapFailed;

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-muted/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Tentukan Titik Pin di Google Maps
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {showInteractiveJsMap
              ? 'Klik peta atau geser pin merah tepat ke pagar/pintu lokasi pengantaran Anda.'
              : 'Pratinjau Google Maps aktif. Gunakan tombol GPS, geser presisi, atau tempel titik dari Google Maps agar kurir tidak salah titik.'}
          </p>
        </div>

        <a
          href={externalMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] items-center rounded-pill border-2 border-primary px-4 py-1.5 text-xs font-semibold text-primary hover:bg-pill/60"
        >
          Buka di Google Maps
        </a>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleLocateBrowserGps}>
          Gunakan Lokasi GPS Saya
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleGeocodeTypedAddress}>
          {showInteractiveJsMap ? 'Cari Titik dari Alamat' : 'Cari Alamat di Google Maps'}
        </Button>
      </div>

      {geoStatus && (
        <p className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground">
          {geoStatus}
        </p>
      )}

      {showInteractiveJsMap ? (
        <div
          ref={mapContainerRef}
          aria-label="Peta interaktif Google Maps pemilih titik pengantaran"
          className="h-72 w-full overflow-hidden rounded-slot border border-border bg-slot sm:h-80"
        />
      ) : (
        <div className="overflow-hidden rounded-slot border border-border bg-slot">
          <iframe
            title="Pratinjau lokasi pengantaran di Google Maps"
            src={buildGoogleMapsEmbedUrl(coordinates, browserKey)}
            className="h-64 w-full border-0 sm:h-72"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
        <span className="font-mono font-medium text-foreground">
          Pin terpilih: {coordinates.latitude.toFixed(6)}, {coordinates.longitude.toFixed(6)}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">Geser halus (±25m):</span>
          <button
            type="button"
            onClick={() => nudgePin(0.00022, 0)}
            className="rounded-md border border-border bg-muted px-2 py-1 font-medium text-foreground hover:bg-pill"
          >
            Utara
          </button>
          <button
            type="button"
            onClick={() => nudgePin(-0.00022, 0)}
            className="rounded-md border border-border bg-muted px-2 py-1 font-medium text-foreground hover:bg-pill"
          >
            Selatan
          </button>
          <button
            type="button"
            onClick={() => nudgePin(0, -0.00022)}
            className="rounded-md border border-border bg-muted px-2 py-1 font-medium text-foreground hover:bg-pill"
          >
            Barat
          </button>
          <button
            type="button"
            onClick={() => nudgePin(0, 0.00022)}
            className="rounded-md border border-border bg-muted px-2 py-1 font-medium text-foreground hover:bg-pill"
          >
            Timur
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="gmaps-paste" className="sr-only">
          Tempel koordinat atau link Google Maps
        </label>
        <input
          id="gmaps-paste"
          type="text"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder="Tempel koordinat (-7.5666, 110.8282) atau link Google Maps (@lat,lng)"
          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground sm:text-sm"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleApplyPastedCoords}
          className="shrink-0"
        >
          Terapkan Titik
        </Button>
      </div>
    </div>
  );
}
