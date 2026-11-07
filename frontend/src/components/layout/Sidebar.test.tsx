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
  it('SALES chỉ thấy Tổng quan/Xuất kho, không thấy Nhập kho/Danh mục/Thiết lập', () => {
    renderSidebar(['outbound:view'], '/inventory');
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    expect(rail).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nhập kho' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Danh mục/ })).not.toBeInTheDocument();
    // menu Tồn kho bị lọc hết vì thiếu stock:view/journal:view
    expect(screen.queryByRole('link', { name: /Tồn kho theo mã/ })).not.toBeInTheDocument();
  });

  it('WAREHOUSE có Nhập kho + Danh mục, không có Thiết lập', () => {
    const perms = ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'];
    renderSidebar(perms, '/inventory');
    expect(screen.getByRole('button', { name: /Danh mục/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Thiết lập' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tồn kho theo mã/ })).toBeInTheDocument();
  });
});
