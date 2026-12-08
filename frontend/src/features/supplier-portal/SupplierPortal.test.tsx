import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SupplierPortalPage from './SupplierPortalPage';
import { RequirePermission } from '../auth/guards';
import { ROUTES } from '../../routes/paths';
import {
  deliverSupplierOrder,
  fetchSupplierOrder,
  fetchSupplierOrders,
  fetchSupplierSummary,
  describeSupplierOrderError,
} from './supplierOrderApi';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  setAccessToken: vi.fn(),
}));

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: (globalThis as any).__portalUser ?? {
      id: 'u1',
      username: 'ncc-abc01',
      fullName: 'NCC ABC',
      role: 'SUPPLIER',
      partnerId: 'KH0012',
      permissions: ['supplier-order:view-own'],
      mustChangePassword: false,
    },
    loading: false,
    login: async () => ({}),
    logout: async () => {},
    refreshMe: async () => null,
  }),
  usePermission: (code: string) =>
    (((globalThis as any).__portalUser?.permissions ?? ['supplier-order:view-own']) as string[]).includes(code),
}));

const mockGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mockPost = api.post as unknown as ReturnType<typeof vi.fn>;
const G = globalThis as any;

const summaryPayload = {
  total: 4,
  confirmed: 1,
  cancelled: 1,
  ordered: 1,
  delivering: 1,
  recent: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      receiptNumber: 'PN-001',
      receivedDate: '2026-11-10',
      supplierCode: 'KH0012',
      supplierName: 'NCC ABC',
      status: 'ORDERED',
      version: 1,
      lines: [{ materialCode: 'VT01', materialName: 'Vật tư 1', unit: 'Cái', quantity: '10.000' }],
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      receiptNumber: 'PN-002',
      receivedDate: '2026-11-11',
      supplierCode: 'KH0012',
      supplierName: 'NCC ABC',
      status: 'CONFIRMED',
      version: 2,
      lines: [{ materialCode: 'VT02', materialName: 'Vật tư 2', unit: 'Cái', quantity: '5.000' }],
    },
  ],
};

const pagePayload = {
  items: summaryPayload.recent,
  total: 4,
  page: 1,
  pageSize: 20,
};

const deliveredPayload = {
  ...summaryPayload.recent[0],
  status: 'DELIVERING',
  version: 2,
};

function mockPortalOk() {
  mockGet.mockImplementation((url: string) => {
    if (url === '/supplier-portal/summary') return Promise.resolve({ data: summaryPayload });
    if (url === '/supplier-portal/orders') return Promise.resolve({ data: pagePayload });
    if (url.startsWith('/supplier-portal/orders/'))
      return Promise.resolve({ data: summaryPayload.recent[0] });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}

/**
 * GĐ4 cổng NCC: client chỉ gọi /supplier-portal/* (scope theo partnerId ở BE),
 * không gọi endpoint nội bộ, đủ 4 mục Tổng quan / Danh sách / Chi tiết / Hồ sơ.
 */
describe('GĐ4 - cổng NCC qua /supplier-portal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete G.__portalUser;
    mockPortalOk();
  });

  it('fetch* gọi đúng tuyến cổng mới kèm bộ lọc', async () => {
    await fetchSupplierSummary();
    await fetchSupplierOrders(2, 20, { status: 'CONFIRMED', from: '2026-11-01', to: '2026-11-30', q: 'PN' });
    await fetchSupplierOrder('11111111-1111-4111-8111-111111111111');
    const urls = mockGet.mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual([
      '/supplier-portal/summary',
      '/supplier-portal/orders',
      '/supplier-portal/orders/11111111-1111-4111-8111-111111111111',
    ]);
    expect(mockGet.mock.calls[1][1]).toMatchObject({
      params: { page: 2, pageSize: 20, status: 'CONFIRMED', from: '2026-11-01', to: '2026-11-30', q: 'PN' },
    });
  }, 45000);

  it('không gọi endpoint nội bộ khi tải cổng NCC', async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Tổng quan')).toBeInTheDocument());
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    const urls = mockGet.mock.calls.map((c) => String(c[0]));
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u.startsWith('/supplier-portal/')).toBe(true);
    expect(urls.some((u) => u.includes('/dashboard') || u.includes('/inventory') || u.includes('/inbound'))).toBe(false);
  }, 45000);

  it('hiển thị tổng quan + đơn gần đây + hồ sơ', async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Tổng đơn')).toBeInTheDocument());
    expect(screen.getByText(/NCC ABC/)).toBeInTheDocument();
    expect(screen.getByText('PN-001')).toBeInTheDocument();
    expect((await screen.findAllByText('Chờ giao hàng')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('tab', { name: 'Hồ sơ' }));
    expect(await screen.findByText('Mã NCC (partnerId)')).toBeInTheDocument();
    expect(screen.getByText('KH0012')).toBeInTheDocument();
  }, 45000);

  it('lọc danh sách gửi đúng params và mở được chi tiết', async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Danh sách đơn nhập' }));
    const search = await screen.findByPlaceholderText('Tìm theo số phiếu');
    fireEvent.change(search, { target: { value: 'PN-001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lọc' }));
    await waitFor(() => {
      const ordersCalls = mockGet.mock.calls.filter((c) => String(c[0]) === '/supplier-portal/orders');
      expect(ordersCalls.length).toBeGreaterThan(0);
      expect(ordersCalls[ordersCalls.length - 1][1]).toMatchObject({ params: expect.objectContaining({ q: 'PN-001' }) });
    });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Xem chi tiết' }))[0]);
    expect(await screen.findByText('Chi tiết đơn nhập')).toBeInTheDocument();
    await waitFor(() =>
      expect(mockGet.mock.calls.some((c) => String(c[0]).startsWith('/supplier-portal/orders/'))).toBe(true),
    );
  }, 45000);

  it('NCC bấm "Xác nhận & giao hàng" gọi POST deliver kèm version', async () => {
    mockPost.mockResolvedValue({ data: deliveredPayload });
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Danh sách đơn nhập' }));
    const deliverBtn = await screen.findByRole('button', { name: 'Xác nhận & giao hàng' });
    fireEvent.click(deliverBtn);
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(
      '/supplier-portal/orders/11111111-1111-4111-8111-111111111111/deliver',
      { version: 1 },
    ));
    expect(await screen.findByText('Đang kiểm nhận')).toBeInTheDocument();
    // Timeout riêng: test này render cả trang cổng NCC (bảng + modal chi tiết)
    // nên chậm hơn test thường. Chạy SONG SONG toàn bộ suite (75 file, jsdom,
    // máy dev tải nặng) thì vượt mốc 15s mặc định của vitest.config.ts.
  }, 45_000);

  it('deliverSupplierOrder gọi đúng tuyến cổng mới', async () => {
    mockPost.mockResolvedValue({ data: deliveredPayload });
    const res = await deliverSupplierOrder('11111111-1111-4111-8111-111111111111', 1);
    expect(mockPost).toHaveBeenCalledWith(
      '/supplier-portal/orders/11111111-1111-4111-8111-111111111111/deliver',
      { version: 1 },
    );
    expect(res.status).toBe('DELIVERING');
  }, 45000);

  it('403 hiển thị thông điệp quyền, không dữ liệu mẫu', async () => {
    mockGet.mockRejectedValue({ response: { status: 403, data: { message: 'Không đủ quyền' } } });
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Không có quyền \(403\)/)).toBeInTheDocument();
    expect(describeSupplierOrderError({ response: { status: 403 } })).toMatch(/403/);
  }, 45000);

  it('404 chi tiết hiển thị trang rỗng thân thiện', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/supplier-portal/summary') return Promise.resolve({ data: { ...summaryPayload, recent: [] } });
      if (url === '/supplier-portal/orders') return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 20 } });
      return Promise.reject({ response: { status: 404, data: { message: 'Không tìm thấy đơn hàng' } } });
    });
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <SupplierPortalPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Chưa có đơn hàng nào cho nhà cung cấp này.')).toBeInTheDocument();
    expect(describeSupplierOrderError({ response: { status: 404 } })).toMatch(/404/);
  }, 45000);

  it('tuyến cổng chặn vai trò nội bộ (RequirePermission)', async () => {
    G.__portalUser = {
      id: 'ktt',
      username: 'ketoantonghop01',
      fullName: 'KTT',
      role: 'GENERAL_ACCOUNTANT',
      partnerId: null,
      permissions: ['journal:view'],
      mustChangePassword: false,
    };
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <Routes>
          <Route
            path={ROUTES.supplierOrders}
            element={
              <RequirePermission code="supplier-order:view-own">
                <div>NOI DUNG CONG NCC</div>
              </RequirePermission>
            }
          />
          <Route path={ROUTES.forbidden} element={<div>TRANG 403</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('TRANG 403')).toBeInTheDocument());
    expect(screen.queryByText('NOI DUNG CONG NCC')).not.toBeInTheDocument();
  }, 45000);
});
