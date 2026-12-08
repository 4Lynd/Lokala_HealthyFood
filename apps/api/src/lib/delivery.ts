// Perhitungan ongkir di server (atas OrderDay).
// Aturan: gratis untuk jarak garis lurus depot → alamat sampai radius tertentu,
// di luar itu dikenakan tarif per km dengan pembulatan KE ATAS:
//   fee = ceil(max(0, jarak - radius)) * tarif per km
// Jarak memakai haversineKm (packages/routing): jarak GARIS LURUS, bukan jarak jalan.
// Semua nominal adalah bilangan bulat rupiah; nilai disimpan/dibekukan di
// OrderDay.deliveryFee saat pesanan dibuat, bukan dihitung ulang saat tampil.
import { calculateDeliveryFee, haversineKm } from '@lokala/routing';
import {
  DELIVERY_FEE_PER_KM_KEY,
  DELIVERY_SETTING_DEFAULTS,
  DEPOT_SETTING_KEY,
  FREE_DELIVERY_RADIUS_KM_KEY,
  MAX_DELIVERY_RADIUS_KM_KEY,
} from '@lokala/shared';
import { db } from './db';

/** Toleransi (km) saat membandingkan jarak dengan radius maksimal pengantaran. */
export const DELIVERY_MAX_RADIUS_EPSILON_KM = 1e-9;

export interface DeliveryConfig {
  depotLat: number;
  depotLng: number;
  freeRadiusKm: number;
  feePerKm: number;
  /** null = tanpa batas radius pengantaran. */
  maxRadiusKm: number | null;
}

function readNonNegativeNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

// Baca setting depot + ongkir dari DB. Mengembalikan null bila depot belum lengkap
// (salah konfigurasi server, bukan salah input user).
export async function loadDeliveryConfig(): Promise<DeliveryConfig | null> {
  const settings = await db.setting.findMany({
    where: {
      key: {
        in: [
          DEPOT_SETTING_KEY,
          FREE_DELIVERY_RADIUS_KM_KEY,
          DELIVERY_FEE_PER_KM_KEY,
          MAX_DELIVERY_RADIUS_KM_KEY,
        ],
      },
    },
  });

  const values: Record<string, unknown> = {};
  for (const setting of settings) {
    values[setting.key] = setting.value;
  }

  const depot = values[DEPOT_SETTING_KEY];
  if (depot === null || depot === undefined || typeof depot !== 'object' || Array.isArray(depot)) {
    return null;
  }
  const depotLat = (depot as { latitude?: unknown }).latitude;
  const depotLng = (depot as { longitude?: unknown }).longitude;
  if (
    typeof depotLat !== 'number' ||
    typeof depotLng !== 'number' ||
    !Number.isFinite(depotLat) ||
    !Number.isFinite(depotLng)
  ) {
    return null;
  }

  const maxRaw = values[MAX_DELIVERY_RADIUS_KM_KEY];
  const maxRadiusKm =
    typeof maxRaw === 'number' && Number.isFinite(maxRaw) && maxRaw >= 0 ? maxRaw : null;

  return {
    depotLat,
    depotLng,
    freeRadiusKm: readNonNegativeNumber(
      values[FREE_DELIVERY_RADIUS_KM_KEY],
      DELIVERY_SETTING_DEFAULTS.freeRadiusKm,
    ),
    feePerKm: readNonNegativeNumber(
      values[DELIVERY_FEE_PER_KM_KEY],
      DELIVERY_SETTING_DEFAULTS.feePerKm,
    ),
    maxRadiusKm,
  };
}

export type DeliveryQuote =
  | { ok: true; distanceKm: number; fee: number }
  | { ok: false; reason: 'NO_DEPOT' }
  | { ok: false; reason: 'NO_COORDINATES' }
  | { ok: false; reason: 'OUT_OF_RANGE'; distanceKm: number; maxRadiusKm: number };

/**
 * Hitung jarak & ongkir untuk satu sesi (satu OrderDay).
 * Kontrak: semua penolakan dikembalikan sebagai union, bukan dilempar.
 */
export function quoteDelivery(args: {
  config: DeliveryConfig | null;
  latitude: number | null | undefined;
  longitude: number | null | undefined;
}): DeliveryQuote {
  const { config, latitude, longitude } = args;
  if (config === null) {
    return { ok: false, reason: 'NO_DEPOT' };
  }
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return { ok: false, reason: 'NO_COORDINATES' };
  }

  const distanceKm = haversineKm(config.depotLat, config.depotLng, latitude, longitude);
  if (!Number.isFinite(distanceKm)) {
    return { ok: false, reason: 'NO_COORDINATES' };
  }

  if (
    config.maxRadiusKm !== null &&
    distanceKm - config.maxRadiusKm > DELIVERY_MAX_RADIUS_EPSILON_KM
  ) {
    return { ok: false, reason: 'OUT_OF_RANGE', distanceKm, maxRadiusKm: config.maxRadiusKm };
  }

  const fee = calculateDeliveryFee({
    distanceKm,
    freeRadiusKm: config.freeRadiusKm,
    feePerKm: config.feePerKm,
  });

  return { ok: true, distanceKm, fee };
}
