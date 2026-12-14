import type { CourierDeliverySession } from '@lokala/shared';
import type { StatusBadgeTone, StatusIconName } from '../components/ui';

export function formatSlotLabel(slot: 'LUNCH' | 'DINNER'): string {
  return slot === 'LUNCH' ? 'Makan Siang' : 'Makan Malam';
}

export function formatSlotWindow(window: {
  courierStart: string;
  courierEnd: string;
}): string {
  return `${window.courierStart}–${window.courierEnd} WIB`;
}

export function getSessionBadgeProps(session: CourierDeliverySession): {
  label: string;
  icon: StatusIconName;
  tone: StatusBadgeTone;
} {
  if (session.trip) {
    if (session.trip.status === 'COMPLETED') {
      return {
        label: 'Trip Selesai',
        icon: 'checkmark-done-circle-outline',
        tone: 'success',
      };
    }
    if (session.trip.status === 'IN_PROGRESS') {
      return {
        label: 'Sedang Mengantar',
        icon: 'bicycle-outline',
        tone: 'accent',
      };
    }
    return {
      label: 'Pilih Rute',
      icon: 'map-outline',
      tone: 'warning',
    };
  }

  if (session.totalStops === 0) {
    return {
      label: 'Belum Ada Tugas',
      icon: 'calendar-outline',
      tone: 'neutral',
    };
  }

  if (session.canStartTrip) {
    return {
      label: `Siap Mulai (${session.readyCount} READY)`,
      icon: 'checkmark-circle-outline',
      tone: 'success',
    };
  }

  if (session.readyCount === 0) {
    return {
      label: 'Menunggu Dapur READY',
      icon: 'time-outline',
      tone: 'warning',
    };
  }

  return {
    label: 'Di Luar Jendela Antar',
    icon: 'lock-closed-outline',
    tone: 'neutral',
  };
}

export function getOrderDayBadgeProps(status: string): {
  label: string;
  icon: StatusIconName;
  tone: StatusBadgeTone;
} {
  switch (status) {
    case 'READY':
      return { label: 'READY', icon: 'checkmark-circle-outline', tone: 'success' };
    case 'OUT_FOR_DELIVERY':
      return { label: 'Diantar', icon: 'bicycle-outline', tone: 'accent' };
    case 'DELIVERED':
      return { label: 'Terkirim', icon: 'checkmark-done-outline', tone: 'success' };
    case 'FAILED':
      return { label: 'Gagal', icon: 'close-circle-outline', tone: 'error' };
    case 'IN_PRODUCTION':
      return { label: 'Dimasak', icon: 'flame-outline', tone: 'warning' };
    default:
      return { label: status, icon: 'ellipse-outline', tone: 'neutral' };
  }
}
