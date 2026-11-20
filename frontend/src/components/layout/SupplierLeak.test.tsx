import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { RequireAnyPermissions, DASHBOARD_PERMISSIONS } from '../../features/auth/guards';
import { ROUTES } from '../../routes/paths';

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__nccUser ?? null, loading: false, logout: async () => {} }),
  usePermission: (code: string) =>
    ((globalThis as any).__nccUser?.permissions ?? []).includes(code),
}));

const G = globalThis as any;
const NCC_PERMS = ['supplier-order:view-own'];

/**
 * GĐ2 vá rò rỉ vai trò Nhà cung cấp.
 * NCC chỉ có supplier-order:view-own (docs/02-design/authorization-matrix.md).
 * Phải: không thấy Tổng quan nội bộ, không thấy ô tìm kiếm toàn cục,
 * không thấy thẻ "Kho đang làm việc" (KCTY), không thấy chuông nội bộ.
 */
describe('GĐ2 - NCC không thấy giao diện nội bộ', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__nccUser = { username: 'ncc-abc01', fullName: 'NCC ABC', role: 'SUPPLIER', permissions: NCC_PERMS };
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('Sidebar: NCC không thấy rail Tổng quan và không thấy thẻ kho đang làm việc', () => {
    const { container } = render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <Sidebar />
      </MemoryRouter>,
    );
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    expect(Array.from(rail.querySelectorAll('a[aria-label]')).map((a) => a.getAttribute('aria-label'))).not.toContain('Tổng quan');
    expect(container.querySelector('.warehouse-card')).toBeNull();
    expect(screen.queryByText('KHO ĐANG LÀM VIỆC')).not.toBeInTheDocument();
    expect(screen.queryByText('Mã kho: KCTY')).not.toBeInTheDocument();
  });

  it('Sidebar: NCC vẫn thấy mục cổng NCC của mình', () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.supplierOrders]}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Đơn của NCC' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Đơn hàng của tôi/ })).toBeInTheDocument();
  });

  it('Sidebar: vai trò nội bộ GIỮ NGUYÊN menu và thẻ kho', () => {
    G.__nccUser = {
      username: 'ketoantonghop01', fullName: 'KTT', role: 'GENERAL_ACCOUNTANT',
      permissions: ['journal:view', 'stock:view', 'catalog:view', 'inbound:manage', 'history:view', 'user:manage'],
    };
    const { container } = render(
      <MemoryRouter initialEntries={[ROUTES.inventoryJournal]}>
        <Sidebar />
      </MemoryRouter>,
    );
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    expect(Array.from(rail.querySelectorAll('a[aria-label]')).map((a) => a.getAttribute('aria-label'))).toContain('Tổng quan');
    expect(container.querySelector('.warehouse-card')).not.toBeNull();
  });

  it('Header: NCC không thấy ô tìm kiếm toàn cục và không thấy chuông thông báo nội bộ', () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('textbox', { name: 'Tìm kiếm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thông báo/ })).not.toBeInTheDocument();
  });

  it('Header: vai trò nội bộ GIỮ NGUYÊN ô tìm kiếm và chuông thông báo', () => {
    G.__nccUser = {
      username: 'ketoankho01', fullName: 'KHO', role: 'WAREHOUSE_ACCOUNTANT',
      permissions: ['stock:view', 'journal:view'],
    };
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    expect(screen.getByRole('textbox', { name: 'Tìm kiếm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thông báo/ })).toBeInTheDocument();
  });

  it('Tuyến Tổng quan: NCC bị chuyển về trang Không có quyền', async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.dashboard]}>
        <Routes>
          <Route
            path={ROUTES.dashboard}
            element={
              <RequireAnyPermissions codes={DASHBOARD_PERMISSIONS}>
                <div>NOI DUNG TONG QUAN</div>
              </RequireAnyPermissions>
            }
          />
          <Route path={ROUTES.forbidden} element={<div>TRANG 403</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('TRANG 403')).toBeInTheDocument());
    expect(screen.queryByText('NOI DUNG TONG QUAN')).not.toBeInTheDocument();
  });

  it('Tuyến Tổng quan: vai trò nội bộ vẫn vào được', async () => {
    G.__nccUser = {
      username: 'giamdoc01', fullName: 'GD', role: 'DIRECTOR',
      permissions: ['stock:view', 'journal:view'],
    };
    render(
      <MemoryRouter initialEntries={[ROUTES.dashboard]}>
        <Routes>
          <Route
            path={ROUTES.dashboard}
            element={
              <RequireAnyPermissions codes={DASHBOARD_PERMISSIONS}>
                <div>NOI DUNG TONG QUAN</div>
              </RequireAnyPermissions>
            }
          />
          <Route path={ROUTES.forbidden} element={<div>TRANG 403</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('NOI DUNG TONG QUAN')).toBeInTheDocument());
  });
});
