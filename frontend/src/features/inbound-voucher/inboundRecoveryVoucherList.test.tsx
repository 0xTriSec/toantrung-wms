/**
 * HỒI QUY BA 2026-11-29 (lần 2) — Bảng kê phiếu nhập kho PHẢI hiển thị
 * PHIẾU THU HỒI (bảng `material_returns`) đồng bộ với phiếu nhập kho.
 *
 * Vì sao:
 *  Vật tư thu hồi về kho THUHOI từ CÔNG TRÌNH nằm ở bảng KHÁC
 *  (`material_returns`, không phải `goods_receipt_notes`). Trước đây bảng kê
 *  chỉ gọi `GET /inbound-vouchers` -> kế toán KHÔNG thấy phiếu thu hồi, không
 *  đối chiếu được tồn kho thu hồi.
 *
 * Ràng buộc: KHÔNG đổi API/BE. Dùng endpoint READ-ONLY sẵn có
 * `GET /recovery/returns`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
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
}));

import InboundVoucherListPage from './InboundVoucherListPage';

const G = globalThis as any;

function renderList() {
  G.__inUser = {
    permissions: ['inbound:manage', 'journal:view', 'recovery:manage'],
  };
  return render(
    <MemoryRouter>
      <InboundVoucherListPage />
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
    },
  ],
  ...over,
});

describe('Bang ke phieu nhap kho — hien thi PHIEN THU HOI (BA 2026-11-29 lan 2)', () => {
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
  });
  afterEach(() => cleanup());

  it('hien so phieu thu hoi (TH...) cung bang ke phieu nhap', async () => {
    renderList();
    await waitFor(
      () => expect(screen.queryByText('TH2026000001')).toBeInTheDocument(),
      { timeout: 15000 },
    );
    // Phiếu nhập kho vẫn còn -> KHÔNG mất dữ liệu cũ.
    // `getAllByText` vì mã VT xuất hiện ở cả thuộc tính `title` và thẻ span.
    expect(screen.getAllByText('N_A35').length).toBeGreaterThan(0);
  });

  it('trang thai PENDING_PROCESSING -> nhan "Thu hồi" (KHONG lo ma tho)', async () => {
    renderList();
    await waitFor(
      () => expect(screen.queryByText('TH2026000001')).toBeInTheDocument(),
      { timeout: 15000 },
    );
    // Badge trạng thái render bằng AntD `Tag` -> class `.ant-tag`.
    const badges = () =>
      Array.from(document.querySelectorAll('.ant-tag')).map(
        (b) => b.textContent ?? '',
      );
    expect(badges().some((t) => t.includes('Thu hồi'))).toBe(true);
    // KHÔNG lộ mã thô của DB cho kế toán.
    expect(badges().some((t) => t.includes('PENDING_PROCESSING'))).toBe(false);
  });

  it('object tiep nhan la MA CONG TRINH (van tu cong trinh, khong phai NCC)', async () => {
    renderList();
    await waitFor(
      () => expect(screen.queryByText('TH2026000001')).toBeInTheDocument(),
      { timeout: 15000 },
    );
    expect(screen.queryByText(/CT_DEMO_001/)).toBeInTheDocument();
  });

  it('LOI API thu hoi KHONG lam hong bang ke phieu nhap', async () => {
    G.__recList = async () => {
      throw { response: { status: 403 } };
    };
    renderList();
    await waitFor(
      () => expect(screen.queryByText(/Bảng kê phiếu nhập kho/)).toBeInTheDocument(),
      { timeout: 15000 },
    );
    // Không có phiếu thu hồi, nhưng trang vẫn bình thường (không lỗi).
    expect(screen.queryByText('TH2026000001')).not.toBeInTheDocument();
    expect(screen.queryByText(/Không đọc được dữ liệu phiếu nhập/)).not.toBeInTheDocument();
  }, 15000);
});
