import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// ---------------------------------------------------------------------------
// Hồi quy BA 2026-11-29 — Danh mục công trình (/material-catalog/projects).
//   1. Drawer "Xem" phải hiển thị VẬT TƯ đã nhập/xuất của công trình
//      (trả lời: "công trình này họ nhập gì?").
//   2. Bấm SỐ PHIẾU xuất phải mở được phiếu 02-VT (đồng bộ trang Xuất/Journal).
// ---------------------------------------------------------------------------

vi.mock('../../components/VoucherPrint02VT', () => ({
  default: () => null,
}));

const apiGet = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({
  api: {
    get: apiGet,
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const auth = vi.hoisted(() => ({
  role: 'WAREHOUSE_ACCOUNTANT',
  permissions: ['catalog:view', 'catalog:manage', 'inbound:manage', 'outbound:view'],
}));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: auth }),
  usePermission: (code: string) => auth.permissions.includes(code),
}));

import ProjectManagement from './ProjectManagement';

const PROJECTS = [
  {
    id: 'p-1',
    code: 'CT_UTH_Led',
    name: 'Led UTH',
    description: 'Led cho giang duong',
    isActive: true,
    address: '2 Vo Oanh',
    contractNumber: '2027HD',
    isInternal: false,
    status: 'IN_PROGRESS',
  },
];

const VOUCHERS = [
  {
    id: 'v-1',
    issueNumber: 'PX2026000008',
    recipientId: null,
    issueDate: '2026-11-18',
    createdAt: '2026-11-18T03:00:00.000Z',
    warehouseId: 'w-1',
    warehouseCode: 'KCTY',
    projectId: 'p-1',
    projectCode: 'CT_UTH_Led',
    projectName: 'Led UTH',
    status: 'CONFIRMED',
    createdById: 'u-1',
    createdByName: 'Ke toan kho',
    approvedById: null,
    approvedAt: null,
    cancelReason: null,
    rejectedReason: null,
    version: 1,
    lines: [
      {
        id: 'l-1',
        materialCode: 'ALU-AC-IN',
        batchId: null,
        quantity: '5.000',
        materialName: 'Alu Alucrest trong nha 3mmx0,10mm',
        materialUnit: 'Cai',
      },
    ],
  },
];

const MATERIALS = [
  {
    materialCode: 'ALU-AC-IN',
    materialName: 'Alu Alucrest trong nha 3mmx0,10mm',
    unit: 'Cai',
    issuedQuantity: '100.000',
    receivedQuantity: '20.000',
    returnedQuantity: '30.000',
    recoverableQuantity: '70.000',
    issueCount: 3,
    receiptCount: 1,
  },
];

beforeEach(() => {
  apiGet.mockReset();
  apiGet.mockImplementation((url: string) => {
    if (url.includes('/project-sites') && url.includes('/materials')) {
      return Promise.resolve({ data: { items: MATERIALS, total: MATERIALS.length } });
    }
    if (url.includes('/project-sites')) {
      return Promise.resolve({ data: { items: PROJECTS, total: PROJECTS.length } });
    }
    if (url.includes('/outbound-vouchers')) {
      return Promise.resolve({ data: { items: VOUCHERS, total: VOUCHERS.length } });
    }
    return Promise.resolve({ data: { items: [], total: 0 } });
  });
});

afterEach(() => cleanup());

async function openDetail() {
  render(<ProjectManagement />);
  await waitFor(() => {
    expect(screen.getByText('CT_UTH_Led')).toBeTruthy();
  });
  await fireEvent.click(screen.getAllByRole('button', { name: 'Xem' })[0]);
  await waitFor(() => {
    expect(screen.getByText('Vật tư đã nhập / xuất')).toBeTruthy();
  });
}

describe('Danh mục công trình — drawer chi tiết (BA 2026-11-29)', () => {
  it('gọi API lấy vật tư của công trình khi mở drawer Xem', async () => {
    await openDetail();

    await waitFor(() => {
      expect(
        apiGet.mock.calls.some((call) =>
          String(call[0]).includes('/project-sites/p-1/materials'),
        ),
      ).toBe(true);
    });
  }, 45000);

  it('hiển thị bảng vật tư đã nhập / xuất kèm số lượng còn thu hồi được', async () => {
    await openDetail();

    await waitFor(() => {
      expect(screen.getByText('ALU-AC-IN')).toBeTruthy();
    });
    expect(screen.getByText('Alu Alucrest trong nha 3mmx0,10mm')).toBeTruthy();
    // Cột "CÒN THU HỒI ĐƯỢC" — 70.000 (Decimal 3 chữ số lẻ = 70).
    expect(screen.getAllByText('CÒN THU HỒI ĐƯỢC').length).toBeGreaterThan(0);
    expect(screen.getByText('70')).toBeTruthy();
  }, 45000);

  it('hiển thị bảng phiếu xuất của công trình', async () => {
    await openDetail();

    await waitFor(() => {
      expect(screen.getByText('PX2026000008')).toBeTruthy();
    });
  }, 45000);

  it('bấm số phiếu xuất mở modal phiếu 02-VT', async () => {
    await openDetail();

    const voucherButton = await waitFor(() =>
      screen.getByRole('button', { name: 'PX2026000008' }),
    );
    await fireEvent.click(voucherButton);

    await waitFor(() => {
      expect(screen.getByText(/Phiếu xuất kho/)).toBeTruthy();
    });
    expect(screen.getByText(/chi tiết phiếu xuất của công trình/i)).toBeTruthy();
    // Timeout riêng: test này dựng drawer + modal (nhiều component AntD) nên
    // chậm hơn test thường. Chạy SONG SONG toàn bộ suite (75 file, jsdom,
    // máy dev tải nặng) thì vượt mốc 15s mặc định của vitest.config.ts.
  }, 45_000);
});
