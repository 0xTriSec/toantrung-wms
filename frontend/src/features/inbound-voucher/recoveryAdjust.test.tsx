/**
 * HỒI QUY BA 2026-11-29 (lần 6) — nút "Điều chỉnh" ở dòng PHIẾU THU HỒI.
 *
 * Vì sao:
 *  Phiếu thu hồi nằm ở bảng `material_returns` — KHÔNG có trong
 *  `apiVouchers` (phiếu nhập kho) cũng KHÔNG có trong localStorage. Handler
 *  `onAdjust` trước đây chỉ tra 2 nguồn đó -> rơi xuống nhánh cuối và báo
 *  "Không tìm thấy phiếu gốc để điều chỉnh" (dead-end, kế toán bị chặn).
 *
 * NGHIỆP VỤ ĐÃ CHỐT (lần 6, sau khi BA phản ánh lỗi lặp phiếu):
 *  - "Điều chỉnh" = SỬA TẠI CHỖ phiếu gốc: GIỮ NGUYÊN số chứng từ
 *    (TH12345), sửa số lượng/tình trạng vật tư, submit gọi
 *    `PATCH /recovery/returns/:id`.
 *  - KHÔNG lập phiếu MỚI (bút toán đỏ) — làm bảng kê lệch với sổ cái.
 *  - Kho đích vẫn là THUHOI -> form phải mở ở CHẾ ĐỘ THU HỒI (bắt buộc
 *    Mã SPCT), với nút "Lưu điều chỉnh".
 *
 * Ràng buộc: KHÔNG đổi API/BE.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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
  fetchRecoveryReturn: (...a: unknown[]) => (globalThis as any).__recOne(...a),
  // BA lần 6: điều chỉnh sửa tại chỗ -> gọi PATCH /recovery/returns/:id.
  updateRecoveryReturn: async () => (globalThis as any).__recOne(),
  // Form điều chỉnh (PurchaseOrderFormPage) gọi 2 hàm này để gợi ý vật tư
  // thu hồi theo công trình — trả rỗng để test không phụ thuộc network.
  fetchRecoveryMaterialSuggestions: async () => [],
  fetchRecoveryProjectMaterials: async () => [],
}));

import InboundVoucherListPage from './InboundVoucherListPage';
import PurchaseOrderFormPage from './PurchaseOrderFormPage';

const G = globalThis as any;

function renderList() {
  G.__inUser = {
    permissions: ['inbound:manage', 'journal:view', 'recovery:manage'],
  };
  return render(
    <MemoryRouter initialEntries={['/inbound-voucher']}>
      <Routes>
        {/* Route THẬT của app: /inbound-voucher/create -> PurchaseOrderFormPage */}
        <Route path="/inbound-voucher" element={<InboundVoucherListPage />} />
        <Route path="/inbound-voucher/create" element={<PurchaseOrderFormPage />} />
        {/*
          Route THẬT cho ĐIỀU CHỈNH PHIẾU THU HỒI (BA lần 6): sửa tại chỗ
          -> mở form SỬA theo id của `material_returns`, giữ số chứng từ.
        */}
        <Route path="/inbound-voucher/:id/edit" element={<PurchaseOrderFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const inbound = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  warehouseId: 'KCTY',
  receivedDate: '2026-11-10',
  supplierId: 'SUP1',
  lines: [{ materialId: 'N_A35', quantity: '5' }],
  status: 'DRAFT',
  version: 1,
  createdBy: 'u1',
  ...over,
});

const recovery = (over: Record<string, unknown> = {}) => ({
  id: 'ret-1',
  returnNumber: 'TH2026000001',
  returnDate: '2026-11-20',
  status: 'PENDING_PROCESSING',
  warehouseCode: 'THUHOI',
  warehouseName: 'Kho Thu Hoi',
  projectCode: 'CT_DEMO_001',
  projectName: 'Cong trinh demo',
  lines: [
    {
      materialCode: 'ALU-TC-IN',
      materialName: 'Vat tu thu hoi',
      unit: 'Cai',
      quantity: '3',
      materialCondition: 'usable',
    },
  ],
  ...over,
});

/** Bấm nút "Điều chỉnh" ở dòng chứa số phiếu `docNumber`. */
function clickAdjust(docNumber: string) {
  const cell = screen.getAllByText(docNumber)[0];
  const row = cell.closest('tr');
  const buttons = Array.from(row?.querySelectorAll('button') ?? []);
  const btn = buttons.find((b) => (b.textContent ?? '').includes('Điều chỉnh'));
  if (!btn) throw new Error('khong tim thay nut Dieu chinh');
  // `fireEvent` tự bọc `act()` -> navigate flush đúng (click thô có thể bị
  // batch ra ngoài act -> route chưa đổi khi assert).
  fireEvent.click(btn);
}

describe('Dieu chinh PHIEN THU HOI (BA 2026-11-29 lan 6)', () => {
  beforeEach(() => {
    localStorage.clear();
    G.__inOne = async () => {
      throw { response: { status: 404 } };
    };
    G.__inList = async () => ({
      items: [inbound()],
      total: 1,
      page: 1,
      pageSize: 100,
    });
    G.__recList = async () => ({
      items: [recovery()],
      total: 1,
      page: 1,
      pageSize: 100,
    });
    G.__recOne = async () => recovery();
  });
  afterEach(() => cleanup());

  it('KHONG bao loi "Khong tim thay phieu goc de dieu chinh"', async () => {
    renderList();
    await waitFor(
      () => expect(screen.queryByText('TH2026000001')).toBeInTheDocument(),
      { timeout: 15000 },
    );
    clickAdjust('TH2026000001');
    await waitFor(() => {
      expect(
        screen.queryByText(/Không tìm thấy phiếu gốc để điều chỉnh/),
      ).not.toBeInTheDocument();
    });
  }, 30000);

  /**
   * BA lần 6: điều chỉnh = SỬA TẠI CHỖ phiếu gốc.
   *
   * Vì sao đổi kỳ vọng so với lần 5:
   *   Lần 5 lập PHIẾU MỚI (bút toán đỏ) -> form mở ở route `/create` với nút
   *   "Thu hồi SP công trình". BA phản ánh đúng là sai nghiệp vụ: bấm "Điều
   *   chỉnh" lại sinh ra phiếu mới, số chứng từ bị bắt nhập lại, bảng kê lệch
   *   với sổ cái. Nay sửa tại chỗ -> route `/edit`, GIỮ số chứng từ gốc,
   *   nút "Lưu điều chỉnh", vẫn ở CHẾ ĐỘ THU HỒI (kho THUHOI + Mã SPCT).
   */
  it('mo form dieu chinh o CHE DO THU HOI va GIU so chung tu goc', async () => {
    renderList();
    await waitFor(
      () => expect(screen.queryByText('TH2026000001')).toBeInTheDocument(),
      { timeout: 15000 },
    );
    clickAdjust('TH2026000001');
    // Form điều chỉnh mở -> kho nhập kế thừa = THUHOI (kho thu hồi).
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    // Nút là "Lưu điều chỉnh" (KHÔNG phải "Thu hồi SP công trình" — nút đó
    // thuộc luồng TẠO phiếu mới) và KHÔNG phải luồng mua hàng.
    expect(screen.queryByText('Lưu điều chỉnh')).toBeInTheDocument();
    expect(screen.queryByText('Gửi nhà cung cấp')).not.toBeInTheDocument();
    // Mã SPCT bắt buộc (vật tư thu hồi đến từ công trình).
    expect(document.body.textContent).toContain('Mã SPCT');
    // Số chứng từ GỐC được giữ nguyên (không bắt nhập lại, không gợi ý mới).
    const docNumber = document.querySelector<HTMLInputElement>('#documentNumber');
    expect(docNumber?.value).toBe('TH2026000001');
  }, 30000);
});
