/**
 * Test hồi quy BUG-DỰT-01/02 (2026-11-28).
 *
 * Mục tiêu: bảo đảm các trang bảng kê phiếu nhập (kế toán) và Cổng nhà cung cấp
 * KHÔNG quay lại pattern poll gốc (setInterval + focus/visibilitychange không
 * debounce + setState vô điều kiện) — vì đó là gốc rễ giao diện "dựt dựt".
 *
 * Cách kiểm tra: mock module `notifications/polling` để đếm số lần mỗi trang
 * dùng hook `useStablePolling` (poll nền có debounce + so sánh nội dung).
 * Nếu trang nào bỏ hook này và tự `setInterval` -> test đỏ.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const pollingCalls = { count: 0 };

vi.mock('./notifications/polling', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('./notifications/polling')>();
  return {
    ...actual,
    useStablePolling: (...args: unknown[]) => {
      const enabled = args[0];
      const options = (args[3] ?? {}) as { immediate?: boolean };
      // Chỉ đếm hook "poll nền" (immediate = false), không đếm lần tải đầu.
      if (enabled && options.immediate === false) {
        pollingCalls.count += 1;
      }
      return actual.useStablePolling(
        ...(args as Parameters<typeof actual.useStablePolling>),
      );
    },
  };
});

vi.mock('./auth/AuthContext', () => ({
  useAuth: () => ({
    user: (globalThis as any).__jwtUser ?? null,
    logout: vi.fn(),
  }),
}));

vi.mock('./inbound-voucher/inboundVoucherApi', () => ({
  fetchInboundVouchers: async () => ({
    items: [
      {
        id: 'v1',
        warehouseId: 'KCTY',
        receivedDate: '2026-11-10',
        supplierId: 'SUP1',
        lines: [{ materialId: 'N_A35', quantity: '5' }],
        status: 'DRAFT',
        version: 1,
        createdBy: 'u1',
      },
    ],
    total: 1,
    page: 1,
    pageSize: 100,
  }),
  fetchInboundVoucher: async () => {
    throw { response: { status: 404 } };
  },
  cancelInboundVoucher: async () => undefined,
  transitionInboundVoucher: async () => undefined,
}));

vi.mock('./supplier-portal/supplierOrderApi', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('./supplier-portal/supplierOrderApi')>();
  return {
    ...actual,
    fetchSupplierSummary: async () => ({
      total: 1,
      confirmed: 0,
      cancelled: 0,
      recent: [],
    }),
    fetchSupplierOrders: async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }),
  };
});

import InboundVoucherListPage from './inbound-voucher/InboundVoucherListPage';
import SupplierPortalPage from './supplier-portal/SupplierPortalPage';

describe('Không còn poll setInterval gây dựt giao diện', () => {
  beforeEach(() => {
    pollingCalls.count = 0;
    (globalThis as any).__jwtUser = {
      permissions: ['inbound:manage', 'journal:view', 'journal:cancel'],
      partnerId: null,
    };
  });

  afterEach(() => cleanup());

  it('Bảng kê phiếu nhập dùng useStablePolling (debounce + so sánh nội dung)', async () => {
    render(
      <MemoryRouter>
        <InboundVoucherListPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(pollingCalls.count).toBeGreaterThan(0), {
      timeout: 15000,
    });
  });

  it('Cổng nhà cung cấp dùng useStablePolling (debounce + so sánh nội dung)', async () => {
    render(
      <MemoryRouter>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(pollingCalls.count).toBeGreaterThan(0), {
      timeout: 15000,
    });
  });
});
