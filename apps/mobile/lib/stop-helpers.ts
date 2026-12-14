import type { CourierDeliveryItem, TripStatus } from '@lokala/shared';
import type { StatusBadgeTone, StatusIconName } from '../components/ui';
import { getApiBaseUrl } from './env';
import {
  extractApiErrorMessage,
  hydrateAccessTokenFromStorage,
  refreshAccessToken,
} from './api-client';

export function buildGoogleMapsDirectionsUrl(
  latitude: number,
  longitude: number,
): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

export function buildPhoneCallUrl(phone: string): string {
  const sanitized = phone.replace(/[^+\d]/g, '');
  return `tel:${sanitized}`;
}

export function canCompleteTrip(
  tripStatus: TripStatus | undefined,
  items: CourierDeliveryItem[],
): boolean {
  if (tripStatus !== 'IN_PROGRESS' || items.length === 0) return false;
  return items.every(
    (item) => item.stopStatus === 'DELIVERED' || item.stopStatus === 'FAILED',
  );
}

export interface TripStopSummary {
  total: number;
  delivered: number;
  failed: number;
  pending: number;
  totalBoxes: number;
}

export function summarizeTripStops(items: CourierDeliveryItem[]): TripStopSummary {
  let delivered = 0;
  let failed = 0;
  let pending = 0;
  let totalBoxes = 0;

  for (const item of items) {
    totalBoxes += item.quantity;
    if (item.stopStatus === 'DELIVERED') {
      delivered += 1;
    } else if (item.stopStatus === 'FAILED') {
      failed += 1;
    } else {
      pending += 1;
    }
  }

  return {
    total: items.length,
    delivered,
    failed,
    pending,
    totalBoxes,
  };
}

export function getStopBadgeProps(status: CourierDeliveryItem['stopStatus']): {
  label: string;
  icon: StatusIconName;
  tone: StatusBadgeTone;
} {
  switch (status) {
    case 'DELIVERED':
      return {
        label: 'Terkirim',
        icon: 'checkmark-circle-outline',
        tone: 'success',
      };
    case 'FAILED':
      return {
        label: 'Gagal',
        icon: 'close-circle-outline',
        tone: 'error',
      };
    default:
      return {
        label: 'Menunggu',
        icon: 'time-outline',
        tone: 'warning',
      };
  }
}

export async function submitStopStatusMultipart(input: {
  stopId: string;
  status: 'DELIVERED' | 'FAILED';
  reason?: string;
  photoUri?: string;
  photoMimeType?: string;
}): Promise<void> {
  const buildFormData = () => {
    const form = new FormData();
    form.append('status', input.status);
    if (input.reason) {
      form.append('reason', input.reason);
    }
    if (input.photoUri) {
      const mime = input.photoMimeType ?? 'image/jpeg';
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      const filePart = {
        uri: input.photoUri,
        name: `proof.${ext}`,
        type: mime,
      };
      form.append('photo', filePart);
    }
    return form;
  };

  let token = await hydrateAccessTokenFromStorage();
  const url = `${getApiBaseUrl()}/api/v1/courier/stops/${input.stopId}`;

  let res = await fetch(url, {
    method: 'PATCH',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: buildFormData(),
  });

  if (res.status === 401) {
    token = await refreshAccessToken();
    if (token) {
      res = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: buildFormData(),
      });
    }
  }

  if (!res.ok) {
    let errBody: unknown = null;
    try {
      errBody = await res.json();
    } catch {
      errBody = null;
    }
    throw new Error(extractApiErrorMessage(errBody, 'Gagal memperbarui status stop'));
  }
}
