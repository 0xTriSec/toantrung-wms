import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Form } from 'antd';

// ---------------------------------------------------------------------------
// Hồi quy BA 2026-11-29 — Kho thu hồi:
//   * Chọn kho nhập = THUHOI  -> ẩn "Mã KH / Đối tượng nhập",
//     hiện "Mã SPCT (Công trình)" (bắt buộc) và gợi ý danh mục công trình.
//   * Vật tư thu hồi về TỪ CÔNG TRÌNH -> không có nhà cung cấp.
// ---------------------------------------------------------------------------

vi.mock('./ReceiptExcelImportModal', () => ({ default: () => null }));

const apiPost = vi.hoisted(() => vi.fn());
const apiGet = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({
  api: { post: apiPost, get: apiGet, put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const auth = vi.hoisted(() => ({
  role: 'WAREHOUSE_ACCOUNTANT',
  permissions: [
    'catalog:view',
    'catalog:manage',
    'inbound:manage',
    'journal:view',
    'stock:view',
    'stocktake:manage',
    'recovery:manage',
    'ccdc:manage',
  ],
}));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: auth }) }));

import ReceiptGeneralInfo from './ReceiptGeneralInfo';

const WAREHOUSES = [
  { warehouseCode: 'KCTY', warehouseName: 'Kho công ty' },
  { warehouseCode: 'THUHOI', warehouseName: 'Kho thu hồi' },
];
const SUPPLIERS = [
  { id: 's1', code: 'KH0012', name: 'NCC ABC', isActive: true },
  { id: 's2', code: 'KH0034', name: 'NCC XYZ', isActive: true },
];
const PROJECTS = [
  { id: 'p1', code: 'CT_DEMO_001', name: 'Công trình mẫu 001', isActive: true },
  { id: 'p2', code: 'CT_DEMO_002', name: 'Công trình mẫu 002', isActive: true },
];

/** Trả lệnh theo URL để test từng endpoint BE. */
function mockApiRoutes() {
  apiGet.mockImplementation((url: string) => {
    if (url.includes('/warehouses')) {
      // GET /warehouses/all trả { items: [...] }
      return Promise.resolve({ data: { items: WAREHOUSES } });
    }
    if (url.includes('/suppliers')) {
      return Promise.resolve({ data: { items: SUPPLIERS, total: SUPPLIERS.length } });
    }
    if (url.includes('/project-sites')) {
      return Promise.resolve({ data: { items: PROJECTS, total: PROJECTS.length } });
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
    if (url.includes('/inbound-vouchers')) {
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 20 } });
    }
    return Promise.resolve({ data: [] });
  });
}

beforeEach(() => {
  localStorage.clear();
  apiPost.mockReset();
  apiGet.mockReset();
  mockApiRoutes();
});

afterEach(() => cleanup());

/** Render phần thông tin chung của form nhập kho. */
async function renderGeneralInfo() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root!: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(
      <MemoryRouter>
        <Form>
          <ReceiptGeneralInfo />
        </Form>
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { container, root };
}

/**
 * Chọn kho nhập trong Select "Kho nhập".
 *
 * Ant Design `Form.Item` gắn `id` cho control = `${formId}_${fieldName}`.
 * Ta tìm theo `id` chứa tên field để không phụ thuộc prefix của form.
 */
async function selectWarehouse(container: HTMLElement, code: string) {
  const field = container.querySelector<HTMLElement>('#warehouseCode');
  expect(field).toBeTruthy();
  const trigger = field!.querySelector<HTMLElement>('.ant-select-selector')
    ?? field!;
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

describe('Kho thu hồi — ẩn Mã KH, hiện Mã SPCT (BA 2026-11-29)', () => {
  it('mặc định (chưa chọn kho) vẫn hiện ô Mã KH / Đối tượng nhập', async () => {
    const { container, root } = await renderGeneralInfo();
    await waitFor(() => {
      expect(container.textContent).toContain('Mã KH / Đối tượng nhập');
    });
    expect(container.textContent).not.toContain('Mã SPCT (Công trình)');
    await act(async () => root.unmount());
  });

  it('chọn kho THUHOI -> ẩn Mã KH, hiện Mã SPCT (Công trình)', async () => {
    const { container, root } = await renderGeneralInfo();

    await selectWarehouse(container, 'THUHOI');

    await waitFor(() => {
      expect(container.textContent).toContain('Mã SPCT (Công trình)');
    });
    expect(container.textContent).not.toContain('Mã KH / Đối tượng nhập');

    await act(async () => root.unmount());
  });

  it('gợi ý Mã SPCT lấy từ danh mục công trình của BE', async () => {
    const { container, root } = await renderGeneralInfo();
    await selectWarehouse(container, 'THUHOI');

    // Đã gọi API danh mục công trình.
    await waitFor(() => {
      expect(
        apiGet.mock.calls.some((call) => String(call[0]).includes('/project-sites')),
      ).toBe(true);
    });

    // Mở dropdown Mã SPCT -> có gợi ý từ danh mục.
    const projectField = container.querySelector<HTMLElement>('#recoveryProjectCode');
    expect(projectField).toBeTruthy();
    const projectTrigger =
      projectField!.querySelector<HTMLElement>('.ant-select-selector')
      ?? projectField!;
    await act(async () => {
      fireEvent.mouseDown(projectTrigger);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => {
      expect(document.body.textContent).toContain('CT_DEMO_001');
    });

    await act(async () => root.unmount());
  });

  it('chọn lại kho thường -> Mã KH hiện lại, Mã SPCT bị ẩn', async () => {
    const { container, root } = await renderGeneralInfo();

    await selectWarehouse(container, 'THUHOI');
    await waitFor(() => {
      expect(container.textContent).toContain('Mã SPCT (Công trình)');
    });

    await selectWarehouse(container, 'KCTY');
    await waitFor(() => {
      expect(container.textContent).toContain('Mã KH / Đối tượng nhập');
    });
    expect(container.textContent).not.toContain('Mã SPCT (Công trình)');

    await act(async () => root.unmount());
  });
});
