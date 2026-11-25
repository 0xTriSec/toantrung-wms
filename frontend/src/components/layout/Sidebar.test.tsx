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

describe('Sidebar nhóm nhật ký và tồn kho tách riêng (BA 2026-11-24 15h40: 1 trang Nhật Ký)', () => {
  const ALL_PERMS = [
    'stock:view', 'journal:view', 'inbound:manage', 'outbound:view',
    'stocktake:manage', 'catalog:view', 'history:view', 'user:manage',
  ];

  function sideMenuLabels(): string[] {
    return Array.from(document.querySelectorAll('.side-menu a')).map(
      (a) => a.textContent?.replace(/[\u203a›]/g, '').trim() ?? '',
    );
  }

  it('route nhật ký chỉ hiện menu nhật ký, route tồn chỉ hiện menu tồn', () => {
    // BA 2026-11-24 15h40: chỉ còn 1 trang nhật ký duy nhất.
    const journalPaths = [
      '/inventory/journal',
      '/inventory/journal-in',
      '/inventory/journal-out',
    ];
    const stockPaths = [
      '/inventory',
      '/inventory/tools',
      '/inventory/recovered',
      '/inventory/lots',
      '/inventory/stock-card',
    ];

    for (const path of journalPaths) {
      const { unmount } = renderSidebar(ALL_PERMS, path);
      const labels = sideMenuLabels();
      expect(new Set(labels).size, `trùng mục tại ${path}`).toBe(labels.length);
      expect(labels).toEqual([
        'Nhật Ký Nhập - Xuất',
      ]);
      expect(document.querySelector('.side-group-title')?.textContent, path).toBe('Nhật Ký Nhập - Xuất');
      unmount();
    }

    for (const path of stockPaths) {
      const { unmount } = renderSidebar(ALL_PERMS, path);
      const labels = sideMenuLabels();
      expect(new Set(labels).size, `trùng mục tại ${path}`).toBe(labels.length);
      expect(labels).toEqual([
        'Tồn kho theo mã vật tư',
        'Tồn theo công cụ dụng cụ',
        'Tồn theo vật tư thu hồi',
        'Tồn theo mã lô',
        'Thẻ kho',
      ]);
      expect(document.querySelector('.side-group-title')?.textContent, path).toBe('Tồn kho');
      unmount();
    }
  });

  it('mọi route nhật ký / tồn kho đều hiển thị đúng tiêu đề nhóm tách riêng', () => {
    for (const path of ['/inventory/journal', '/inventory/journal-in', '/inventory/journal-out']) {
      const { unmount } = renderSidebar(ALL_PERMS, path);
      expect(document.querySelector('.side-group-title')?.textContent, path).toBe('Nhật Ký Nhập - Xuất');
      unmount();
    }
    for (const path of ['/inventory', '/inventory/lots', '/inventory/stock-card']) {
      const { unmount } = renderSidebar(ALL_PERMS, path);
      expect(document.querySelector('.side-group-title')?.textContent, path).toBe('Tồn kho');
      unmount();
    }
  });

  it('rail có hai biểu tượng riêng: Nhật Ký Nhập - Xuất đứng trước Tồn kho', () => {
    renderSidebar(ALL_PERMS, '/inventory');
    const rail = screen.getByRole('complementary', { name: 'Nhóm chức năng' });
    const labels = Array.from(rail.querySelectorAll('a[aria-label]')).map((a) =>
      a.getAttribute('aria-label'),
    );
    expect(labels).toContain('Nhật Ký Nhập - Xuất');
    expect(labels).toContain('Tồn kho');
    // Nhật Ký Nhập - Xuất đứng trước Tồn kho (trên cùng theo yêu cầu BA)
    expect(labels.indexOf('Nhật Ký Nhập - Xuất')).toBeLessThan(labels.indexOf('Tồn kho'));
  });

  it('tách quyền nghiêm: journal:view chỉ thấy Nhật Ký, stock:view chỉ thấy Tồn kho', () => {
    const { unmount } = renderSidebar(['journal:view'], '/inventory/journal');
    expect(screen.getAllByRole('link', { name: 'Nhật Ký Nhập - Xuất' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('link', { name: 'Tồn kho' })).not.toBeInTheDocument();
    // side-menu chỉ có đúng 1 mục duy nhất
    expect(Array.from(document.querySelectorAll('.side-menu a')).map((a) => a.textContent?.replace(/[›]/g, '').trim())).toEqual(['Nhật Ký Nhập - Xuất']);
    // chỉ có journal:view nên không thấy các mục cần stock:view
    expect(screen.queryByRole('link', { name: /Tồn kho theo mã/ })).not.toBeInTheDocument();
    unmount();

    renderSidebar(['stock:view'], '/inventory');
    expect(screen.getByRole('link', { name: 'Tồn kho' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nhật Ký Nhập - Xuất' })).not.toBeInTheDocument();
  });
});
