/**
 * HỒI QUY BA 2026-11-29 lần 6 — ĐIỀU CHỈNH PHIẾU THU HỒI (sửa tại chỗ).
 *
 * Vì sao cần test này:
 *   BA phản ánh 3 lỗi liên quan nhau:
 *     1. Bấm "Điều chỉnh" phiếu TH12345 -> form mở với SỐ CHỨNG TỪ TRỐNG
 *        và gợi ý `TH12347` (bắt nhập lại số mới).
 *     2. Lưu lại -> SINH RA PHIẾU MỚI (TH12346/TH12347) thay vì sửa phiếu gốc.
 *     3. `/audit-log` không hiện thao tác điều chỉnh phiếu thu hồi.
 *
 * Hợp đồng đã chốt:
 *   - Số chứng từ GIỮ NGUYÊN (TH12345) trong form điều chỉnh.
 *   - Submit gọi `PATCH /recovery/returns/:id` — KHÔNG gọi `POST` (tạo mới).
 *   - BE ghi `audit_logs` action `RECOVERY_RETURN_UPDATE` -> `/audit-log` hiện
 *     badge "Điều chỉnh", đối tượng "Phiếu thu hồi", mã tham chiếu TH12345.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('./ReceiptExcelImportModal', () => ({ default: () => null }));

const apiPost = vi.hoisted(() => vi.fn());
const apiGet = vi.hoisted(() => vi.fn());
const apiPut = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({
  api: {
    post: apiPost,
    get: apiGet,
    put: apiPut,
    patch: apiPatch,
    delete: vi.fn(),
  },
}));

const auth = vi.hoisted(() => ({
  role: 'WAREHOUSE_ACCOUNTANT',
  permissions: [
    'catalog:view',
    'catalog:manage',
    'inbound:manage',
    'outbound:view',
    'outbound:create',
    'outbound:confirm',
    'journal:view',
    'stock:view',
    'stocktake:manage',
    'recovery:manage',
    'ccdc:manage',
    'report:export',
    'ai:use',
  ],
}));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: auth }) }));

import PurchaseOrderFormPage from './PurchaseOrderFormPage';

const WAREHOUSES = [
  { warehouseCode: 'KCTY', warehouseName: 'Kho công ty' },
  { warehouseCode: 'THUHOI', warehouseName: 'Kho thu hồi' },
];
const SUPPLIERS = [{ id: 's1', code: 'KH0012', name: 'NCC ABC', isActive: true }];
const PROJECTS = [
  { id: 'p1', code: 'CT_DEMO_001', name: 'Công trình mẫu 001', isActive: true },
];
const MATERIALS = [
  { id: 'm1', code: 'CABINET', name: 'CABINET', unit: 'Cái', isActive: true },
];

const RECOVERY_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

/** Dữ liệu phiếu thu hồi gốc mà bảng kê truyền sang form khi bấm "Điều chỉnh". */
const RECOVERY_ADJUSTMENT_STATE = {
  recoveryAdjustment: {
    recoveryId: RECOVERY_ID,
    sourceDocumentNumber: 'TH12345',
    returnDate: '2026-11-29',
    projectCode: 'CT_UTH_Led',
    warehouseCode: 'THUHOI',
    note: 'Thu hồi vật tư từ công trình',
    materials: [
      {
        materialCode: 'CABINET',
        materialName: 'CABINET',
        unit: 'Cái',
        quantity: 9,
        projectCode: 'CT_UTH_Led',
        condition: 'usable',
      },
    ],
  },
};

function mockApiRoutes() {
  apiGet.mockImplementation((url: string) => {
    if (url.includes('/warehouses')) {
      return Promise.resolve({ data: { items: WAREHOUSES } });
    }
    if (url.includes('/suppliers')) {
      return Promise.resolve({ data: { items: SUPPLIERS, total: SUPPLIERS.length } });
    }
    if (url.includes('/project-sites')) {
      return Promise.resolve({ data: { items: PROJECTS, total: PROJECTS.length } });
    }
    if (url.includes('/materials')) {
      return Promise.resolve({ data: { items: MATERIALS, total: MATERIALS.length } });
    }
    if (url.includes('/recovery/returns')) {
      return Promise.resolve({
        data: { items: [], total: 0, page: 1, pageSize: 100 },
      });
    }
    if (url.includes('/inbound-vouchers')) {
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 20 } });
    }
    return Promise.resolve({ data: [] });
  });
  apiPost.mockResolvedValue({ data: { id: RECOVERY_ID } });
  apiPatch.mockResolvedValue({
    data: {
      id: RECOVERY_ID,
      returnNumber: 'TH12345',
      returnDate: '2026-11-29',
      status: 'PENDING_PROCESSING',
      warehouseCode: 'THUHOI',
      projectCode: 'CT_UTH_Led',
      lines: [],
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  apiPost.mockReset();
  apiGet.mockReset();
  apiPut.mockReset();
  apiPatch.mockReset();
  mockApiRoutes();
});

afterEach(() => cleanup());

function renderAdjustForm() {
  return render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: `/inbound-voucher/${RECOVERY_ID}/edit`,
          state: RECOVERY_ADJUSTMENT_STATE,
        },
      ]}
    >
      <Routes>
        <Route
          path="/inbound-voucher/:id/edit"
          element={<PurchaseOrderFormPage />}
        />
        <Route path="/inbound-voucher" element={<div>BANG KE</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Điều chỉnh phiếu thu hồi — giữ số chứng từ & sửa tại chỗ', () => {
  it('GIỮ NGUYÊN số chứng từ gốc (TH12345) trong form điều chỉnh', async () => {
    renderAdjustForm();

    await waitFor(() => {
      const input = document.querySelector<HTMLInputElement>('#documentNumber');
      expect(input).toBeTruthy();
      expect(input!.value).toBe('TH12345');
    });
  });

  it('hiển thị tiêu đề "Điều chỉnh phiếu thu hồi" (không phải "Tạo phiếu nhập")', async () => {
    renderAdjustForm();
    await waitFor(() => {
      expect(screen.getByText('Điều chỉnh phiếu thu hồi')).toBeTruthy();
    });
  });

  it('nút bấm là "Lưu điều chỉnh" (không phải "Thu hồi SP công trình")', async () => {
    renderAdjustForm();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Lưu điều chỉnh/i })).toBeTruthy();
    });
  });

  it('submit gọi PATCH /recovery/returns/:id và KHÔNG gọi POST (không sinh phiếu mới)', async () => {
    renderAdjustForm();

    const saveButton = await screen.findByRole('button', { name: /Lưu điều chỉnh/i });
    await act(async () => {
      fireEvent.click(saveButton);
    });

    await waitFor(() => {
      expect(apiPatch).toHaveBeenCalledTimes(1);
    });

    const [url, payload] = apiPatch.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe(`/recovery/returns/${RECOVERY_ID}`);
    // KHÔNG được gửi số chứng từ trong payload điều chỉnh (BE không cho đổi).
    expect(payload.returnNumber).toBeUndefined();
    expect(payload.projectId).toBe('CT_UTH_Led');
    expect(payload.warehouseId).toBe('THUHOI');
    expect(Array.isArray(payload.lines)).toBe(true);

    // Điểm mấu chốt: KHÔNG sinh phiếu mới.
    expect(apiPost).not.toHaveBeenCalled();
  });
});
