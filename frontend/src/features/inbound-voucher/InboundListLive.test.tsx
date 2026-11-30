import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./ReceiptExcelImportModal', () => ({ default: () => null }));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__inUser ?? null }),
}));
vi.mock('./inboundVoucherApi', () => ({
  fetchInboundVouchers: (...a: unknown[]) => (globalThis as any).__inList(...a),
  fetchInboundVoucher: (...a: unknown[]) => (globalThis as any).__inOne(...a),
  cancelInboundVoucher: (...a: unknown[]) => (globalThis as any).__inCancel?.(...a),
  transitionInboundVoucher: (...a: unknown[]) => (globalThis as any).__inTransition?.(...a),
  confirmInboundVoucher: (...a: unknown[]) => (globalThis as any).__inConfirm?.(...a),
}));

import InboundVoucherListPage from './InboundVoucherListPage';

const G = globalThis as any;
function renderList() {
  G.__inUser = { permissions: ['inbound:manage', 'journal:view', 'journal:update', 'journal:cancel'] };
  return render(<MemoryRouter><InboundVoucherListPage /></MemoryRouter>);
}
const v = (over: Record<string, unknown> = {}) => ({
  id: 'v1', warehouseId: 'KCTY', receivedDate: '2026-11-10', supplierId: 'SUP1',
  lines: [{ materialId: 'N_A35', quantity: '5' }], status: 'DRAFT', version: 1,
  createdBy: 'u1', ...over,
});

describe('InboundVoucherListPage live (Bac 1, BUG-R17-01)', () => {
  beforeEach(() => { localStorage.clear(); G.__inOne = async () => { throw { response: { status: 404 } }; }; });
  afterEach(() => cleanup());
  it('API rong 200 + items [] van giu phieu local chua dong bo, KHONG roi mau', async () => {
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([{ id: 'local1', documentNumber: 'LOCAL', documentDate: '2026-01-01', warehouseCode: 'KCTY', materials: [] }]));
    G.__inList = async () => ({ items: [], total: 0, page: 1, pageSize: 100 });
    renderList();
    await waitFor(() => expect(screen.queryByText(/Bảng kê phiếu nhập kho/)).toBeInTheDocument(), { timeout: 15000 });
    // cho fetch xong: khong co banner mau, khong co loi doc
    await waitFor(() => expect(G.__inList).toBeDefined(), { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByText('Dữ liệu mẫu')).not.toBeInTheDocument();
    expect(screen.queryByText(/Không đọc được dữ liệu phiếu nhập/)).not.toBeInTheDocument();
    // Phieu local chua dong bo phai hien de tranh tao xong trang danh sach.
    expect(screen.queryByText('LOCAL')).toBeInTheDocument();
  }, 15000);
  it.each([
    [401, /Phiên đăng nhập hết hạn/],
    [403, /không có quyền xem/],
    [503, /chưa sẵn sàng/],
  ])('loi %i roi mau kem bieu ngu', async (status, phrase) => {
    G.__inList = async () => { throw { response: { status } }; };
    renderList();
    await waitFor(() => expect(screen.getByText('Dữ liệu mẫu')).toBeInTheDocument());
    expect(screen.getAllByText(phrase).length).toBeGreaterThan(0);
  });
  it('mat mang (khong response) roi mau kem bieu ngu', async () => {
    G.__inList = async () => { throw new Error('Network Error'); };
    renderList();
    await waitFor(() => expect(screen.getByText('Dữ liệu mẫu')).toBeInTheDocument());
    expect(screen.getByText(/Mất kết nối máy chủ/)).toBeInTheDocument();
  });
  it('loi nghiep vu 500 KHONG roi mau, hien loi that + nut Thu lai', async () => {
    G.__inList = async () => { throw { response: { status: 500 } }; };
    renderList();
    await waitFor(() => expect(screen.getByText(/Không đọc được dữ liệu phiếu nhập/)).toBeInTheDocument());
    expect(screen.queryByText('Dữ liệu mẫu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  // BA 2026-11-30: DELIVERING -> bấm "Xác nhận" 1 lần là nhập kho thành công.
  // Không navigate sang /receiving, không hỏi số lượng kiểm đếm.
  it('nut Xac nhan tren dong DELIVERING goi confirm truc tiep', async () => {
    const confirmSpy = vi.fn(async () => ({}) as any);
    G.__inConfirm = confirmSpy;
    G.__inList = async () => ({ items: [v({ id: 'v-deliver', status: 'DELIVERING', version: 3 })], total: 1 });
    const { container } = renderList();
    await waitFor(() => expect(container.textContent).toContain('Xác nhận'), { timeout: 3000 });
    expect(screen.queryByText('Kiểm nhận')).not.toBeInTheDocument();
    const btn = Array.from(container.querySelectorAll('button, a')).find((el) => el.textContent?.trim() === 'Xác nhận');
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith('v-deliver', 3));
  });
});
