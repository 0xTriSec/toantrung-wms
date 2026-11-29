import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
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

const ok = (items: unknown[]) => async () => ({
  items, total: items.length, page: 1, pageSize: 20,
  from: null, to: '2026-11-17', asOf: '2026-11-17T00:00:00Z',
});

describe('Cot "Trang thai" cua Nhat ky Nhap - Xuat dong bo voi phieu goc', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('phieu NHAP: hien 6 nhan theo vong doi (Nhap / NCC da nhan don / Cho kiem nhan / Da ghi nhan / Hoan thanh / Da huy)', async () => {
    G.__jFetch = ok([
      mv({ id: 'a1', documentNumber: 'PNK-DRAFT', sourceType: 'RECEIPT', sourceStatus: 'DRAFT' }),
      mv({ id: 'a2', documentNumber: 'PNK-ORDERED', sourceType: 'RECEIPT', sourceStatus: 'ORDERED' }),
      mv({ id: 'a3', documentNumber: 'PNK-DELIV', sourceType: 'RECEIPT', sourceStatus: 'DELIVERING' }),
      mv({ id: 'a4', documentNumber: 'PNK-REC', sourceType: 'RECEIPT', sourceStatus: 'CONFIRMED' }),
      mv({
        id: 'a5', documentNumber: 'PNK-DONE', sourceType: 'RECEIPT',
        sourceStatus: 'CONFIRMED', lotCode: 'LOT-1', sourceConfirmedBy: 'u1',
      }),
      mv({ id: 'a6', documentNumber: 'PNK-CANC', sourceType: 'RECEIPT', sourceStatus: 'CANCELLED' }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('PNK-DRAFT')).toBeInTheDocument());
    // ⚠ Scope vào CỘT TRẠNG THÁI (badge `.badge-*` trong `<td>`).
    // Bộ lọc "Trạng thái phiếu" (BA 2026-11-29 lần 2) cũng có `<option>`
    // cùng nhãn -> `getByText` toàn trang sẽ tìm thấy 2 phần tử.
    const statusBadges = () =>
      Array.from(document.querySelectorAll('td .badge')).map((b) => b.textContent ?? '');
    expect(statusBadges()).toContain('NCC đã nhận đơn');
    expect(statusBadges()).toContain('Chờ kiểm nhận');
    expect(statusBadges()).toContain('Đã ghi nhận');
    expect(statusBadges()).toContain('Hoàn thành');
    expect(statusBadges()).toContain('Đã hủy');
    // "Nháp" xuất hiện cho phiếu nhập DRAFT.
    expect(statusBadges().filter((t) => t === 'Nháp').length).toBeGreaterThan(0);
  });

  it('phieu XUAT: hien 4 nhan theo vong doi (Nhap / Da duyet / Hoan thanh / Da huy)', async () => {
    G.__jFetch = ok([
      mv({ id: 'b1', documentNumber: 'PXK-DRAFT', direction: 'OUT', operationType: 'ISSUE', sourceType: 'ISSUE', sourceStatus: 'DRAFT' }),
      mv({ id: 'b2', documentNumber: 'PXK-APPR', direction: 'OUT', operationType: 'ISSUE', sourceType: 'ISSUE', sourceStatus: 'APPROVED' }),
      mv({ id: 'b3', documentNumber: 'PXK-DONE', direction: 'OUT', operationType: 'ISSUE', sourceType: 'ISSUE', sourceStatus: 'CONFIRMED' }),
      mv({ id: 'b4', documentNumber: 'PXK-CANC', direction: 'OUT', operationType: 'ISSUE', sourceType: 'ISSUE', sourceStatus: 'CANCELLED' }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('PXK-APPR')).toBeInTheDocument());
    // Scope vào cột trạng thái (xem giải thích ở test trên).
    const statusBadges = () =>
      Array.from(document.querySelectorAll('td .badge')).map((b) => b.textContent ?? '');
    expect(statusBadges()).toContain('Đã duyệt');
    expect(statusBadges()).toContain('Hoàn thành');
    expect(statusBadges()).toContain('Đã hủy');
    expect(statusBadges().filter((t) => t === 'Nháp').length).toBeGreaterThan(0);
  });

  it('KHONG con hien nhan chung "Da ghi so" o cot trang thai khi co phieu goc', async () => {
    G.__jFetch = ok([
      mv({ id: 'c1', documentNumber: 'PNK-1', sourceType: 'RECEIPT', sourceStatus: 'ORDERED' }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('PNK-1')).toBeInTheDocument());
    // "Đã ghi sổ" chỉ còn trong phụ đề mô tả, KHÔNG còn trong cột trạng thái.
    const cells = document.querySelectorAll('td');
    const statusCells = Array.from(cells).map((c) => c.textContent ?? '');
    expect(statusCells.some((t) => t.includes('Đã ghi sổ'))).toBe(false);
  });

  it('but toan khong gan phieu goc -> nhan trung tinh, khong bia trang thai', async () => {
    G.__jFetch = ok([
      mv({ id: 'd1', documentNumber: 'OPEN-1', sourceType: 'LEDGER', sourceStatus: null }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('OPEN-1')).toBeInTheDocument());
    expect(screen.getByText('Đã ghi sổ')).toBeInTheDocument();
  });

  it('mo modal chi tiet cung hien trang thai phieu goc, khong phai "Da ghi so"', async () => {
    G.__jFetch = ok([
      mv({ id: 'e1', documentNumber: 'PNK-OPEN', sourceType: 'RECEIPT', sourceStatus: 'DELIVERING' }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('PNK-OPEN')).toBeInTheDocument());
    await waitFor(() => {
      screen.getByRole('button', { name: /PNK-OPEN/ }).click();
    });
    await waitFor(() => expect(screen.getAllByText('Chờ kiểm nhận').length).toBeGreaterThan(0));
  });

  /**
   * HỒI QUY BA 2026-11-29 (lần 2): PHIẾU THU HỒI trong Nhật Ký Nhập – Xuất.
   *
   * Trước đây `sourceStatus = 'PENDING_PROCESSING'` bị hiển thị thô (mã DB)
   * -> kế toán không hiểu. Nay phải hiện "Thu hồi", đồng bộ với Bảng kê
   * phiếu nhập kho + Nhật ký hoạt động.
   */
  it('phieu THU HOI: PENDING_PROCESSING -> "Thu hồi" (KHONG lo ma tho)', async () => {
    G.__jFetch = ok([
      mv({
        id: 'r1', documentNumber: 'TH2026000001', direction: 'IN',
        operationType: 'RETURN', sourceType: 'RETURN',
        sourceStatus: 'PENDING_PROCESSING', warehouseCode: 'THUHOI',
      }),
      mv({
        id: 'r2', documentNumber: 'TH2026000002', direction: 'IN',
        operationType: 'RETURN', sourceType: 'RETURN',
        sourceStatus: 'COMPLETED', warehouseCode: 'THUHOI',
      }),
    ]);
    renderJ();
    await waitFor(() => expect(screen.getByText('TH2026000001')).toBeInTheDocument());
    const statusBadges = () =>
      Array.from(document.querySelectorAll('td .badge')).map((b) => b.textContent ?? '');
    expect(statusBadges()).toContain('Thu hồi');
    expect(statusBadges()).toContain('Hoàn thành');
    // KHÔNG lộ mã thô của DB cho kế toán.
    expect(statusBadges().some((t) => t.includes('PENDING_PROCESSING'))).toBe(false);
  });

  /**
   * HỒI QUY: bộ lọc "Trạng thái phiếu" chỉ hiện dòng thu hồi tương ứng.
   * Lọc client-side trên `sourceStatus` (BE đã trả kèm) -> KHÔNG đụng API/BE.
   */
  it('bo loc "Trang thai phieu" -> chi hien dung nhom phieu thu hoi', async () => {
    G.__jFetch = ok([
      mv({ id: 'f1', documentNumber: 'PNK-1', sourceType: 'RECEIPT', sourceStatus: 'ORDERED' }),
      mv({
        id: 'f2', documentNumber: 'TH-1', direction: 'IN', operationType: 'RETURN',
        sourceType: 'RETURN', sourceStatus: 'PENDING_PROCESSING',
      }),
    ]);
    const { container } = renderJ();
    await waitFor(() => expect(screen.getByText('TH-1')).toBeInTheDocument());

    const select = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Trạng thái phiếu"]',
    );
    expect(select).toBeTruthy();
    // Chọn "Thu hồi".
    await act(async () => {
      fireEvent.change(select!, { target: { value: 'return:PENDING_PROCESSING' } });
    });

    await waitFor(() => {
      const visibleText = document.body.textContent ?? '';
      expect(visibleText).toContain('TH-1');
      expect(visibleText).not.toContain('PNK-1');
    });
  });
});
