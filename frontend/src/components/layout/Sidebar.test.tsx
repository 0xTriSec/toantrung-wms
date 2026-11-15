import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from './Sidebar';

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__sidebarUser ?? null }),
}));

function renderSidebar(permissions: string[], pathname = '/inventory') {
  (globalThis as any).__sidebarUser = { permissions };
  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <Sidebar />
    </MemoryRouter>,
  );
}

describe('Sidebar lọc theo permissions', () => {
  it('chỉ hiển thị một biểu tượng Tổng quan trên thanh chức năng', () => {
    renderSidebar([], '/dashboard');
    expect(screen.getAllByRole('link', { name: 'Tổng quan' })).toHaveLength(1);
  });

  it('SALES chỉ thấy Tổng quan/Xuất kho, không thấy Nhập kho/Danh mục/Thiết lập', () => {
    renderSidebar(['outbound:view'], '/inventory');
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    expect(rail).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nhập kho' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Danh mục' })).not.toBeInTheDocument();
    // menu Tồn kho bị lọc hết vì thiếu stock:view/journal:view
    expect(screen.queryByRole('link', { name: /Tồn kho theo mã/ })).not.toBeInTheDocument();
  });

  it('WAREHOUSE có Nhập kho + Danh mục, không có Thiết lập', () => {
    const perms = ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'];
    renderSidebar(perms, '/inbound-voucher');
    expect(screen.getByRole('link', { name: 'Nhập kho' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Danh mục' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Thiết lập' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Danh sách phiếu nhập/ })).toBeInTheDocument();
  });

  it('tách Nhật ký nhập – xuất thành nhóm riêng, không đặt trong menu Tồn kho', () => {
    const permissions = ['journal:view', 'stock:view'];
    const journalView = renderSidebar(permissions, '/journal');
    expect(screen.getByRole('link', { name: 'Sổ nhật ký' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nhật ký nhập – xuất' })).toBeInTheDocument();
    journalView.unmount();

    renderSidebar(permissions, '/inventory');
    expect(screen.getByRole('link', { name: 'Tồn kho' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nhật ký nhập – xuất' })).not.toBeInTheDocument();
  });

  it('chua dang nhap (user null): chi thay Tong quan, khong thay menu nghiep vu', () => {
    (globalThis as any).__sidebarUser = null;
    render(
      <MemoryRouter initialEntries={['/inventory']}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Nhập kho' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Danh mục' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Thiết lập' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Tồn kho theo mã/ })).not.toBeInTheDocument();
  });

  it('ở trang Báo cáo Mela AI beta vẫn giữ nhóm Báo cáo và 2 mục con', () => {
    const perms = ['stock:view', 'outbound:view'];
    renderSidebar(perms, '/ai-report');
    expect(screen.getByRole('link', { name: /Báo cáo nhập/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Báo cáo Mela AI beta/ })).toBeInTheDocument();
  });
});
