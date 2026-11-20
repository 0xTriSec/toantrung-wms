import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { RequireAnyPermissions, DASHBOARD_PERMISSIONS } from '../../features/auth/guards';
import { ROUTES } from '../../routes/paths';

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__salesUser ?? null, loading: false, logout: async () => {} }),
  usePermission: (code: string) =>
    ((globalThis as any).__salesUser?.permissions ?? []).includes(code),
}));

const G = globalThis as any;
const SALES_PERMS = ['outbound:view'];

/**
 * G2 SALES: Kinh doanh chi co outbound:view — khong thay shell noi bo,
 * khong lot vao Tong quan (giong NCC nhung giu rail Xuat kho).
 */
describe('G2 - SALES khong thay shell noi bo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__salesUser = { username: 'kinhdoanh01', fullName: 'Kinh doanh 01', role: 'SALES', permissions: SALES_PERMS };
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('Sidebar: SALES khong thay rail Tong quan nhung van thay rail Xuat kho, khong thay the kho KCTY', () => {
    const { container } = render(
      <MemoryRouter initialEntries={[ROUTES.outbound]}>
        <Sidebar />
      </MemoryRouter>,
    );
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    const labels = Array.from(rail.querySelectorAll('a[aria-label]')).map((a) => a.getAttribute('aria-label'));
    expect(labels).not.toContain('Tổng quan');
    expect(labels).toContain('Xuất kho');
    expect(container.querySelector('.warehouse-card')).toBeNull();
    expect(screen.queryByText('KHO ĐANG LÀM VIỆC')).not.toBeInTheDocument();
    expect(screen.queryByText('Mã kho: KCTY')).not.toBeInTheDocument();
  });

  it('Sidebar: vai tro noi bo (KTT) VAN thay rail Tong quan va the kho', () => {
    G.__salesUser = {
      username: 'ketoantonghop01', fullName: 'KTT', role: 'GENERAL_ACCOUNTANT',
      permissions: ['journal:view', 'stock:view', 'catalog:view', 'outbound:view', 'outbound:create'],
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

  it('Header: SALES khong thay o tim kiem toan cuc va chuong noi bo', () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('textbox', { name: 'Tìm kiếm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thông báo/ })).not.toBeInTheDocument();
  });

  it('Tuyen Tong quan: SALES bi chan ve trang Khong co quyen', async () => {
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

  it('DASHBOARD_PERMISSIONS khong con outbound:view (SALES chi-xem khong lot Tong quan)', () => {
    expect(DASHBOARD_PERMISSIONS).not.toContain('outbound:view');
  });
});
