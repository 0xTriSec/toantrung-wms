/**
 * HỒI QUY BA 2026-11-30 — Bảng kê phiếu nhập kho (thu hồi):
 * 1. Ngày CT của phiếu THU HỒI phải `DD/MM/YYYY` như mọi phiếu nhập khác,
 *    không được hiện thẳng ISO `YYYY-MM-DD`.
 * 2. Nút HỦY phiếu thu hồi phải gọi endpoint RIÊNG, không báo
 *    "Phiếu không tồn tại hoặc đã bị hủy" (id nằm ở bảng material_returns).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./ReceiptExcelImportModal', () => ({ default: () => null }));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__inUser ?? null }),
}));
vi.mock('./inboundVoucherApi', () => ({
  fetchInboundVouchers: (...a: unknown[]) => (globalThis as any).__inList(...a),
  fetchInboundVoucher: (...a: unknown[]) => (globalThis as any).__inOne(...a),
}));
vi.mock('./recoveryReturnApi', () => ({
  fetchRecoveryReturns: (...a: unknown[]) => (globalThis as any).__recList(...a),
  cancelRecoveryReturn: (...a: unknown[]) => (globalThis as any).__recCancel(...a),
}));

import InboundVoucherListPage from './InboundVoucherListPage';

const G = globalThis as any;

function renderList() {
  G.__inUser = {
    id: 'u-ktk',
    permissions: ['inbound:manage', 'journal:view', 'journal:cancel', 'recovery:manage'],
  };
  return render(
    <MemoryRouter>
      <InboundVoucherListPage />
    </MemoryRouter>,
  );
}

const recovery = (over: Record<string, unknown> = {}) => ({
  id: 'ret-1',
  returnNumber: 'TH2026000001',
  returnDate: '2026-11-30',
  status: 'PENDING_PROCESSING',
  warehouseCode: 'THUHOI',
  projectCode: 'CT_DEMO_001',
  lines: [{ materialCode: 'CABINET', materialName: 'Cabinet', quantity: '9', unit: 'Cai' }],
  ...over,
});

describe('Bảng kê — ngày thu hồi DD/MM/YYYY và hủy phiếu thu hồi', () => {
  beforeEach(() => {
    G.__inList = vi.fn(async () => ({ items: [], total: 0 }));
    G.__inOne = vi.fn(async () => null);
    G.__recList = vi.fn(async () => ({ items: [recovery()], total: 1, page: 1, pageSize: 100 }));
    G.__recCancel = vi.fn(async () => recovery({ status: 'CANCELLED' }));
  });

  afterEach(() => cleanup());

  it('hien ngay thu hoi DD/MM/YYYY, khong phai YYYY-MM-DD', async () => {
    renderList();
    await waitFor(() => expect(screen.getByText('TH2026000001')).toBeTruthy());
    expect(screen.getByText('30/11/2026')).toBeTruthy();
    expect(screen.queryByText('2026-11-30')).toBeNull();
  });

  it('bam Huy mo duoc modal (khong bao phieu khong ton tai) va goi API huy rieng', async () => {
    renderList();
    await waitFor(() => expect(screen.getByText('TH2026000001')).toBeTruthy());
    const row = screen.getByText('TH2026000001').closest('tr') as HTMLElement;
    const cancelButton = Array.from(row.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Hủy',
    )!;
    fireEvent.click(cancelButton);
    expect(await screen.findByPlaceholderText('Bắt buộc nhập lý do hủy phiếu...')).toBeTruthy();
    const textarea = screen.getByPlaceholderText('Bắt buộc nhập lý do hủy phiếu...') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Hủy do thu hồi nhầm công trình' } });
    const confirm = screen.getByRole('button', { name: 'Xác nhận hủy' });
    fireEvent.click(confirm);
    await waitFor(() => expect(G.__recCancel).toHaveBeenCalledWith(
      'ret-1',
      'Hủy do thu hồi nhầm công trình',
    ));
  });
});
