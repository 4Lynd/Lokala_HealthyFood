import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_NAV_ITEMS, isAdminNavActive } from '../components/admin-shell';
import {
  getSidebarItemsForRole,
  isSidebarNavActive,
  USER_SIDEBAR_ITEMS,
} from '../components/workspace-sidebar';
import {
  apiClient,
  configureApiClientForTest,
  resetApiClientStateForTest,
  setAccessToken,
} from './api-client';
import {
  extractApiError,
  formatRefundStatus,
  formatUserRole,
  todayJakartaDateString,
} from './format';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Web ADMIN navigation, WIB helpers, and typed OpenAPI client flows', () => {
  afterEach(() => {
    resetApiClientStateForTest();
    vi.restoreAllMocks();
  });

  it('memetakan sidebar navigasi untuk peran ADMIN dan USER beserta status aktif sub-halaman', () => {
    expect(ADMIN_NAV_ITEMS.map((i) => i.href)).toEqual([
      '/admin',
      '/admin/orders',
      '/admin/assignments',
      // '/admin/refunds', // Disembunyikan sementara sesuai permintaan user.
      '/admin/packages',
      '/admin/settings',
      '/admin/users',
    ]);
    expect(USER_SIDEBAR_ITEMS.map((i) => i.href)).toEqual([
      '/packages',
      '/orders',
      '/address',
    ]);
    expect(getSidebarItemsForRole('ADMIN')).toEqual(ADMIN_NAV_ITEMS);
    expect(getSidebarItemsForRole('USER')).toEqual(USER_SIDEBAR_ITEMS);

    const overviewItem = ADMIN_NAV_ITEMS.find((i) => i.href === '/admin');
    const settingsItem = ADMIN_NAV_ITEMS.find((i) => i.href === '/admin/settings');
    const userPackagesItem = USER_SIDEBAR_ITEMS.find((i) => i.href === '/packages');
    const userOrdersItem = USER_SIDEBAR_ITEMS.find((i) => i.href === '/orders');
    if (!overviewItem || !settingsItem || !userPackagesItem || !userOrdersItem) {
      throw new Error('Item navigasi sidebar tidak lengkap');
    }

    expect(isAdminNavActive('/admin', overviewItem)).toBe(true);
    expect(isAdminNavActive('/admin/settings', overviewItem)).toBe(false);
    expect(isAdminNavActive('/admin/settings', settingsItem)).toBe(true);

    expect(isSidebarNavActive('/packages/seed-weekly-package-001', userPackagesItem)).toBe(true);
    expect(isSidebarNavActive('/orders/ord-123', userOrdersItem)).toBe(true);
    expect(isSidebarNavActive('/address', userOrdersItem)).toBe(false);
  });

  it('menghitung tanggal hari ini dalam zona WIB lintas tengah malam UTC dan memformat label admin', () => {
    // 2026-12-09 18:30 UTC = 2026-12-10 01:30 WIB
    expect(todayJakartaDateString(new Date('2026-12-09T18:30:00.000Z'))).toBe('2026-12-10');
    expect(formatRefundStatus('REQUESTED')).toBe('Menunggu Persetujuan');
    expect(formatRefundStatus('REFUNDED')).toBe('Dana Dikembalikan');
    expect(formatUserRole('COURIER')).toBe('Kurir Pengantaran');
    expect(formatUserRole('ADMIN')).toBe('Admin Operasional');
  });

  it('memanggil endpoint overview & simulasi jarak ongkir di atas 10 km lewat client ter-generate', async () => {
    setAccessToken('admin-test-token');
    configureApiClientForTest({
      fetchImpl: async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/api/v1/admin/overview')) {
          return jsonResponse(
            {
              date: '2026-12-10',
              ordersByStatus: {
                total: 5,
                paid: 3,
                pendingPayment: 1,
                expired: 1,
                cancelled: 0,
                draft: 0,
              },
              financials: {
                grossPaidRevenue: 450000,
                totalDeliveryFeePaid: 15000,
                totalRefundedAmount: 50000,
                netRevenue: 400000,
              },
              todayBoxes: {
                lunchStops: 2,
                lunchBoxes: 4,
                dinnerStops: 1,
                dinnerBoxes: 2,
                totalStops: 3,
                totalBoxes: 6,
              },
              pendingRefundRequests: 1,
              approvedRefundsAwaitingProcess: 0,
              publishedPackagesCount: 1,
              activeCouriersCount: 2,
              readiness: {
                depotConfigured: true,
                depotName: 'Dapur Lokala Surakarta',
                depotAddress: 'Jl. Slamet Riyadi No. 200, Surakarta',
                depotInSurakarta: true,
                freeDeliveryRadiusKm: 10,
                deliveryFeePerKm: 2500,
                maxDeliveryRadiusKm: 25,
                deliveryFeeNeedsAttention: false,
              },
            },
            200,
          );
        }

        if (url.includes('/api/v1/admin/settings/delivery-quote')) {
          return jsonResponse(
            {
              targetLatitude: -7.555,
              targetLongitude: 110.945,
              resolvedFromAddress: false,
              depotLatitude: -7.5666,
              depotLongitude: 110.8282,
              distanceKm: 12.95,
              billableExtraKm: 3,
              freeRadiusKm: 10,
              feePerKm: 2500,
              maxRadiusKm: 25,
              inRange: true,
              deliveryFee: 7500,
            },
            200,
          );
        }

        return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not mocked' } }, 404);
      },
    });

    const overviewRes = await apiClient.GET('/api/v1/admin/overview', {
      params: { query: { date: '2026-12-10' } },
    });
    expect(overviewRes.response.status).toBe(200);
    expect(overviewRes.data?.readiness.depotInSurakarta).toBe(true);
    expect(overviewRes.data?.todayBoxes.totalBoxes).toBe(6);

    const quoteRes = await apiClient.POST('/api/v1/admin/settings/delivery-quote', {
      body: { latitude: -7.555, longitude: 110.945 },
    });
    expect(quoteRes.response.status).toBe(200);
    expect(quoteRes.data?.billableExtraKm).toBe(3);
    expect(quoteRes.data?.deliveryFee).toBe(7500);
  });

  it('menangani proses refund manual (nota RFD) dan penolakan 409 self-deactivate akun admin', async () => {
    setAccessToken('admin-test-token');
    configureApiClientForTest({
      fetchImpl: async (input) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/api/v1/admin/refunds')) {
          return jsonResponse(
            {
              id: 'rfd-1',
              status: 'REFUNDED',
              action: 'PROCESS',
              rfdNo: 'RFD/2026/12/000001',
              paymentStatus: 'PARTIALLY_REFUNDED',
            },
            200,
          );
        }
        return jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'Admin tidak dapat menonaktifkan akunnya sendiri',
            },
          },
          409,
        );
      },
    });

    const rfdRes = await apiClient.PATCH('/api/v1/admin/refunds', {
      body: {
        refundId: 'rfd-1',
        action: 'PROCESS',
        referenceNumber: 'TRF-BCA-001',
      },
    });
    expect(rfdRes.response.status).toBe(200);
    expect(rfdRes.data?.rfdNo).toBe('RFD/2026/12/000001');

    const userRes = await apiClient.PATCH('/api/v1/admin/users/{id}', {
      params: { path: { id: 'admin-self-id' } },
      body: { isActive: false },
    });
    expect(userRes.response.status).toBe(409);
    const err = extractApiError(userRes.error, 'Gagal');
    expect(err.code).toBe('CONFLICT');
    expect(err.message).toContain('menonaktifkan akunnya sendiri');
  });
});
