import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// ---------------------------------------------------------------------------
// Hồi quy BA 2026-11-29 — KHO THU HỒI trên TRANG THẬT /inbound-voucher/create.
//
// ⚠ QUAN TRỌNG: `/inbound-voucher/create` render `PurchaseOrderFormPage`
// (đổi route từ commit 4bbc145). `InboundVoucherFormPage` là code chết —
// test phải nhắm vào `PurchaseOrderFormPage` mới bảo đảm thật sự phủ.
//
//   * Kho nhập = THUHOI  ->  ẩn Mã KH / Đối tượng nhập, hiện Mã SPCT (Công trình)
//     + ẩn "Loại nhập" (vật tư thu hồi không có NCC / loại nhập kho).
//   * ĐÚNG 1 NÚT "Thu hồi SP công trình" — KHÔNG còn "Lưu nháp" /
//     "Gửi nhà cung cấp" (1 lần bấm = ghi nhận xong).
//   * Submit gọi POST /recovery/returns, KHÔNG gọi /inbound-vouchers.
//   * Kho thường: giữ nguyên hành vi cũ (Lưu nháp / Gửi nhà cung cấp ->
//     /inbound-vouchers) -> KHÔNG đụng API.
// ---------------------------------------------------------------------------

vi.mock('./ReceiptExcelImportModal', () => ({ default: () => null }));

const apiPost = vi.hoisted(() => vi.fn());
const apiGet = vi.hoisted(() => vi.fn());
const apiPut = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({
  api: {
    post: apiPost,
    get: apiGet,
    put: apiPut,
    patch: vi.fn(),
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
  { id: 'm1', code: 'R_Q2HI_DEMO', name: 'Module Q2H indoor_DEMO', unit: 'Cái', isActive: true },
];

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
    if (url.includes('/recovery/returns/material-suggestions')) {
      return Promise.resolve({
        data: [
          {
            materialCode: 'R_Q2HI_DEMO',
            materialName: 'Module Q2H indoor_DEMO',
            unit: 'Cái',
            warehouseCode: 'THUHOI',
            availableQuantity: '37.000',
            suggestedCondition: 'usable',
          },
        ],
      });
    }
    if (url.includes('/recovery/returns/project-materials')) {
      return Promise.resolve({
        data: [
          {
            materialCode: 'R_Q2HI_DEMO',
            materialName: 'Module Q2H indoor_DEMO',
            unit: 'Cái',
            issuedQuantity: '100.000',
            returnedQuantity: '30.000',
            recoverableQuantity: '70.000',
            suggestedCondition: 'usable',
            suggestedLotCode: 'LO01',
          },
        ],
      });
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
  apiPost.mockResolvedValue({
    data: {
      id: 'aaaaaaaa-1111-4111-8111-111111111111',
      version: 1,
      returnNumber: 'TH2026000001',
      returnDate: '2026-11-29',
      status: 'PENDING_PROCESSING',
      warehouseCode: 'THUHOI',
      projectCode: 'CT_DEMO_001',
      lines: [],
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  apiPost.mockReset();
  apiGet.mockReset();
  apiPut.mockReset();
  mockApiRoutes();
});

afterEach(() => cleanup());

/** Chọn kho nhập trong Select "Kho nhập". */
async function selectWarehouse(code: string) {
  const field = document.querySelector<HTMLElement>('#warehouseCode');
  expect(field).toBeTruthy();
  const trigger =
    field!.querySelector<HTMLElement>('.ant-select-selector') ?? field!;
  await act(async () => {
    fireEvent.mouseDown(trigger);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const option = Array.from(
    document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
  ).find((el) => el.textContent?.includes(code));
  expect(option).toBeDefined();
  await act(async () => {
    fireEvent.click(option!);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Chọn Mã SPCT trong AutoComplete "Mã SPCT (Công trình)". */
async function selectProject(code: string) {
  const field = document.querySelector<HTMLElement>('#recoveryProjectCode');
  expect(field).toBeTruthy();
  const trigger =
    field!.querySelector<HTMLElement>('.ant-select-selector') ?? field!;
  await act(async () => {
    fireEvent.mouseDown(trigger);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const option = Array.from(
    document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
  ).find((el) => el.textContent?.includes(code));
  expect(option).toBeDefined();
  await act(async () => {
    fireEvent.click(option!);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Nhập mã vật tư + số lượng cho dòng đầu tiên. */
async function fillFirstMaterial() {
  const materialField = document.querySelector<HTMLElement>('#materials_0_materialCode');
  expect(materialField).toBeTruthy();
  await act(async () => {
    fireEvent.mouseDown(
      materialField!.querySelector<HTMLElement>('.ant-select-selector')
        ?? materialField!,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const option = Array.from(
    document.querySelectorAll<HTMLElement>('.ant-select-item-option'),
  ).find((el) => el.textContent?.includes('R_Q2HI_DEMO'));
  expect(option).toBeDefined();
  await act(async () => {
    fireEvent.click(option!);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  const qty = document.querySelector<HTMLElement>('#materials_0_quantity');
  expect(qty).toBeTruthy();
  await act(async () => {
    fireEvent.change(qty!, { target: { value: '5' } });
  });
}

function renderCreatePage() {
  return render(
    <MemoryRouter initialEntries={['/inbound-voucher/create']}>
      <Routes>
        <Route path="/inbound-voucher/create" element={<PurchaseOrderFormPage />} />
        <Route path="/inbound-voucher" element={<div>DONE</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Kho thu hồi — PurchaseOrderFormPage (trang thật /inbound-voucher/create)', () => {
  it('chọn kho THUHOI -> ẩn Mã KH, hiện Mã SPCT (Công trình), ẩn Loại nhập', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('THUHOI');
    await waitFor(() => {
      expect(document.body.textContent).toContain('Mã SPCT (Công trình)');
    });
    expect(document.body.textContent).not.toContain('Mã KH / Đối tượng nhập');
    expect(document.body.textContent).not.toContain('Loại nhập');
  }, 60000);

  it('kho thu hồi chỉ có 1 nút "Thu hồi SP công trình", KHÔNG có Lưu nháp / Gửi nhà cung cấp', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('THUHOI');

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /thu hồi sp công trình/i }),
      ).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'Lưu nháp' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /gửi nhà cung cấp/i }),
    ).toBeNull();
  }, 60000);

  it('chọn Mã SPCT -> TỰ ĐỘNG điền vật tư của công trình (không cần nhập tay)', async () => {
    // Hồi quy bug 2026-11-29: ghi mảng vào Form.List bằng
    // `form.setFieldValue('materials', ...)` KHÔNG kích hoạt lại Form.List ->
    // dòng trong bảng không re-render -> người dùng thấy trống dù form đã có
    // giá trị. Bắt buộc dùng `form.setFieldsValue({ materials: next })`.
    // Ngoài ra BA yêu cầu "mình không cần điền thủ công" -> vật tư phải TỰ
    // ĐỘNG xuất hiện ngay khi gợi ý công trình vừa tải xong.
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('THUHOI');
    await selectProject('CT_DEMO_001');

    // Dòng vật tư phải tự điền: mã + tên + đơn vị + số lượng còn thu hồi.
    await waitFor(() => {
      const nameInput = document.querySelector<HTMLElement>(
        '#materials_0_materialName',
      ) as HTMLInputElement | null;
      expect(nameInput?.value).toBe('Module Q2H indoor_DEMO');
    }, { timeout: 60000 });

    const unitInput = document.querySelector<HTMLElement>(
      '#materials_0_unit',
    ) as HTMLInputElement | null;
    expect(unitInput?.value).toBe('Cái');

    const qtyInput = document.querySelector<HTMLElement>(
      '#materials_0_quantity',
    ) as HTMLInputElement | null;
    expect(qtyInput?.value).toBe('70');

    // Mã công trình đồng bộ xuống dòng vật tư (AutoComplete -> đọc value
    // của input, không đọc textContent).
    const rowProject = document.querySelector<HTMLInputElement>(
      '#materials_0_projectCode',
    );
    expect(rowProject?.value).toBe('CT_DEMO_001');
  }, 60000);

  it('bấm 1 lần "Thu hồi SP công trình" -> POST /recovery/returns, KHÔNG gọi /inbound-vouchers', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('THUHOI');
    await selectProject('CT_DEMO_001');
    await fillFirstMaterial();

    const docNumber = document.querySelector<HTMLElement>('#documentNumber');
    await act(async () => {
      fireEvent.change(docNumber!, { target: { value: 'TH2026000001' } });
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /thu hồi sp công trình/i }),
      );
    });

    await waitFor(() => {
      expect(
        apiPost.mock.calls.some((call) => String(call[0]).includes('/recovery/returns')),
      ).toBe(true);
    });

    // KHÔNG được gọi API phiếu nhập kho cho kho thu hồi.
    expect(
      apiPost.mock.calls.some((call) => String(call[0]).includes('/inbound-vouchers')),
    ).toBe(false);

    // Payload không có supplierId, có projectId.
    const call = apiPost.mock.calls.find((c) =>
      String(c[0]).includes('/recovery/returns'),
    )!;
    const payload = call[1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('supplierId');
    expect(payload.projectId).toBe('CT_DEMO_001');
    expect(payload.warehouseId).toBe('THUHOI');
    expect(Array.isArray(payload.lines)).toBe(true);
  }, 60000);

  it('thiếu Mã SPCT thì báo lỗi và KHÔNG gọi API', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('THUHOI');
    await fillFirstMaterial();

    const docNumber = document.querySelector<HTMLElement>('#documentNumber');
    await act(async () => {
      fireEvent.change(docNumber!, { target: { value: 'TH2026000002' } });
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /thu hồi sp công trình/i }),
      );
    });

    await waitFor(() => {
      expect(document.body.textContent).toContain('mã công trình');
    });
    expect(
      apiPost.mock.calls.some((call) => String(call[0]).includes('/recovery/returns')),
    ).toBe(false);
  }, 60000);

  it('kho thường vẫn hiện nút "Gửi nhà cung cấp" (không đổi hành vi cũ)', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('KCTY');
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /gửi nhà cung cấp/i }),
      ).toBeTruthy();
    });
    expect(
      screen.queryByRole('button', { name: /thu hồi sp công trình/i }),
    ).toBeNull();
  }, 60000);

  it('kho thường vẫn dùng API phiếu nhập kho (không đổi hành vi cũ)', async () => {
    renderCreatePage();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Kho nhập');
    });
    await selectWarehouse('KCTY');
    await waitFor(() => {
      expect(document.body.textContent).toContain('Mã KH / Đối tượng nhập');
    });

    const docNumber = document.querySelector<HTMLElement>('#documentNumber');
    await act(async () => {
      fireEvent.change(docNumber!, { target: { value: 'MH2026000001' } });
    });
    const party = document.querySelector<HTMLElement>('#inboundParty');
    await act(async () => {
      fireEvent.change(party!, { target: { value: 'KH0012' } });
    });
    await fillFirstMaterial();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    });

    await waitFor(() => {
      expect(
        apiPost.mock.calls.some((call) => String(call[0]).includes('/inbound-vouchers')),
      ).toBe(true);
    });
    expect(
      apiPost.mock.calls.some((call) => String(call[0]).includes('/recovery/returns')),
    ).toBe(false);
  }, 60000);
});
