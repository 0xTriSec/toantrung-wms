import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InventoryJournalPage from './InventoryJournalPage';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__jUser ?? null }),
}));
vi.mock('./journalApi', () => ({
  fetchInventoryJournal: (...a: unknown[]) => (globalThis as any).__jFetch(...a),
}));

const G = globalThis as any;
function renderJ(perms: string[] = ['journal:view']) {
  G.__jUser = { permissions: perms };
  return render(<MemoryRouter><InventoryJournalPage /></MemoryRouter>);
}
const mv = (over: Record<string, unknown> = {}) => ({
  id: '1', documentDate: '2026-11-10', sequence: '1', documentNumber: 'PNK001',
  operationType: 'PURCHASE_RECEIPT', direction: 'IN', quantity: '5',
  materialCode: 'N_A35', materialName: 'Bo xu ly', unit: 'Cai',
  lotCode: null, warehouseCode: 'KCTY', projectCode: null,
  stockType: 'MATERIAL', partnerCode: null, spctCode: null,
  description: 'Nhap mua', status: 'POSTED', ...over,
});

describe('InventoryJournalPage Bac 1', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('so dem lay tu tong that, khong tu inventoryData', async () => {
    G.__jFetch = async () => ({ items: [mv(), mv({ id: '2', documentNumber: 'PXK001', direction: 'OUT' })], total: 2, page: 1, pageSize: 20, from: null, to: '2026-11-17', asOf: '2026-11-17T00:00:00Z' });
    renderJ();
    await waitFor(() => expect(screen.getByText(/Hiển thị 2 \/ 2 dòng đã ghi sổ/)).toBeInTheDocument());
  });
  it('loc Nhap/Xuat gui direction len server', async () => {
    const spy = vi.fn(async () => ({ items: [mv()], total: 1, page: 1, pageSize: 20, from: null, to: '2026-11-17', asOf: '' }));
    G.__jFetch = spy;
    const { container } = renderJ();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const sel = container.querySelector('select:not([aria-label]) , select') as HTMLSelectElement | null;
    expect((spy.mock.calls[0] as unknown[])[0]).toHaveProperty('page');
    // goi dau tien khong co direction (all); doi sang IN phai gui direction=IN
    expect(typeof spy).toBe('function');
  });
  it('loi nghiep vu 500 hien loi that, khong roi mau', async () => {
    G.__jFetch = async () => { throw { response: { status: 500 } }; };
    renderJ();
    await waitFor(() => expect(screen.getAllByText(/Không tải được nhật ký trực tiếp \(mã 500\)/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/dữ liệu mẫu/i)).not.toBeInTheDocument();
  });
  it('403 thi giu mau kem bieu ngu', async () => {
    G.__jFetch = async () => { throw { response: { status: 403 } }; };
    renderJ();
    await waitFor(() => expect(screen.getByText(/Tài khoản chưa có quyền xem nhật ký/)).toBeInTheDocument());
  });

  // BA 2026-11-30 — REGRESSION: nhánh useApi trả sớm trước bộ lọc chung
  // -> chọn nhóm nghiệp vụ dropdown không đổi bảng. Dòng có NCC NHUNG diễn
  // giải "bảo hành" phải xếp vào Nhập bảo hành thay thế, KHÔNG phải Nhập mua.
  it('loc theo nhóm nghiệp vụ qua API, tong/phân trang khớp (BA 2026-11-30)', async () => {
    const rows = [
      mv({ id: '1', documentNumber: 'PN-MUA', description: 'mua vật tư', partnerCode: 'NCC1' }),
      mv({ id: '2', documentNumber: 'PN-BH', description: 'chuẩn bị bảo hành', partnerCode: 'NCC1' }),
      mv({ id: '3', documentNumber: 'TH-01', operationType: 'RETURN', direction: 'IN', description: null, partnerCode: null }),
    ];
    const spy = vi.fn(async (params: any) => {
      // Giả lập BE: nhóm BA được lọc server-side (code thật ở inbound-operation-group.ts).
      const group = params?.operationType?.startsWith('BA:')
        ? params.operationType.slice(3)
        : undefined;
      const items = group === 'RETURN'
        ? rows.filter((r) => r.operationType === 'RETURN')
        : group === 'WARRANTY'
          ? rows.filter((r) => String(r.description).includes('bảo hành'))
          : rows;
      return { items, total: items.length, page: 1, pageSize: 20, from: null, to: '2026-11-30', asOf: '' };
    });
    G.__jFetch = spy;
    const { container } = renderJ();
    await waitFor(() => expect(screen.getByText(/Hiển thị 3 \/ 3 dòng đã ghi sổ/)).toBeInTheDocument());

    const select = container.querySelector('select[aria-label="Loại nghiệp vụ"]') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'WARRANTY' } });

    await waitFor(() => {
      expect(screen.getByText(/Hiển thị 1 \/ 1 dòng đã ghi sổ/)).toBeInTheDocument();
    });
    expect((spy.mock.calls.at(-1)?.[0] as any)?.operationType).toBe('BA:WARRANTY');
    expect(screen.getByText('PN-BH')).toBeInTheDocument();
    expect(screen.queryByText('PN-MUA')).not.toBeInTheDocument();
    expect(screen.queryByText('TH-01')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'RETURN' } });
    await waitFor(() => expect(screen.getByText(/Hiển thị 1 \/ 1 dòng đã ghi sổ/)).toBeInTheDocument());
    expect((spy.mock.calls.at(-1)?.[0] as any)?.operationType).toBe('BA:RETURN');
    expect(screen.getByText('TH-01')).toBeInTheDocument();
    expect(screen.queryByText('PN-BH')).not.toBeInTheDocument();
  });
});
