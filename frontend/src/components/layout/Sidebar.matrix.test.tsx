import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from './Sidebar';
import { ROUTES } from '../../routes/paths';

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: (globalThis as any).__sidebarUser ?? null }),
}));

// Vai tro thoat tu ma tran quyen trong backend/prisma/seed.ts
const WAREHOUSE_PERMS = [
  'catalog:view', 'catalog:manage', 'inbound:manage', 'outbound:view', 'outbound:create',
  'outbound:confirm', 'journal:view', 'stock:view', 'stocktake:manage', 'recovery:manage',
  'ccdc:manage', 'report:export', 'ai:use',
];
const GENERAL_PERMS = [
  ...WAREHOUSE_PERMS, 'journal:update', 'journal:cancel', 'history:view', 'stocktake:approve',
  'costing:adjust', 'user:manage',
];
const DIRECTOR_PERMS = ['outbound:view', 'outbound:approve', 'stock:view', 'report:export'];
const SALES_PERMS = ['outbound:view'];
const SUPPLIER_PERMS = ['supplier-order:view-own'];

function render(path: string, permissions: string[] | null) {
  (globalThis as any).__sidebarUser = permissions ? { permissions } : null;
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar />
    </MemoryRouter>,
  );
}

function parse(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sectionTitle = doc.querySelector('.side-group-title')?.textContent ?? null;
  const menu = [...doc.querySelectorAll('.side-menu a')].map((a) => ({
    label: a.textContent?.replace(/[\u203a›]/g, '').trim() ?? '',
    href: a.getAttribute('href'),
    active: a.classList.contains('active'),
  }));
  const rail = [...doc.querySelectorAll('.rail nav a')].map((a) => ({
    label: a.getAttribute('aria-label'),
    href: a.getAttribute('href'),
    active: a.classList.contains('active'),
  }));
  return { sectionTitle, menu, rail };
}

describe('Sidebar theo ma tran quyen that', () => {
  it('WAREHOUSE_ACCOUNTANT: icon Nhat Ky rieng (1 muc) + nhom Ton kho (5 muc), khong trung', () => {
    const journal = parse(render(ROUTES.inventoryJournal, WAREHOUSE_PERMS));
    expect(journal.sectionTitle).toBe('Nhật Ký Nhập - Xuất');
    expect(journal.menu.map((m) => m.label)).toEqual([
      'Nhật Ký Nhập - Xuất',
    ]);
    expect(new Set(journal.menu.map((m) => m.label)).size).toBe(journal.menu.length);

    const stock = parse(render(ROUTES.inventory, WAREHOUSE_PERMS));
    expect(stock.sectionTitle).toBe('Tồn kho');
    expect(stock.menu.map((m) => m.label)).toEqual([
      'Tồn kho theo mã vật tư',
      'Tồn theo công cụ dụng cụ',
      'Tồn theo vật tư thu hồi',
      'Tồn theo mã lô',
      'Thẻ kho',
    ]);
    expect(new Set(stock.menu.map((m) => m.label)).size).toBe(stock.menu.length);

    // Rail co 2 bieu tuong rieng, Nhat Ky dung truoc Ton kho
    expect(journal.rail.filter((r) => r.label === 'Nhật Ký Nhập - Xuất')).toHaveLength(1);
    expect(journal.rail.filter((r) => r.label === 'Tồn kho')).toHaveLength(1);
    expect(journal.rail.filter((r) => r.label === 'Nhật ký')).toHaveLength(0);
  });

  it('route nhat ky chi hien menu nhat ky, route ton chi hien menu ton', () => {
    for (const path of [ROUTES.inventoryJournal, ROUTES.inventoryJournalIn, ROUTES.inventoryJournalOut]) {
      const { sectionTitle, menu } = parse(render(path, WAREHOUSE_PERMS));
      expect(sectionTitle, path).toBe('Nhật Ký Nhập - Xuất');
      expect(menu.map((m) => m.label), path).toEqual([
        'Nhật Ký Nhập - Xuất',
      ]);
    }
    for (const path of [ROUTES.inventory, ROUTES.inventoryTools, ROUTES.inventoryRecovered, ROUTES.inventoryLots, ROUTES.inventoryStockCard]) {
      const { sectionTitle, menu } = parse(render(path, WAREHOUSE_PERMS));
      expect(sectionTitle, path).toBe('Tồn kho');
      expect(menu.map((m) => m.label), path).toEqual([
        'Tồn kho theo mã vật tư',
        'Tồn theo công cụ dụng cụ',
        'Tồn theo vật tư thu hồi',
        'Tồn theo mã lô',
        'Thẻ kho',
      ]);
    }
  });

  it('DIRECTOR: chi stock:view, khong co journal:view -> van thay nhom ton kho', () => {
    const { sectionTitle, menu, rail } = parse(render(ROUTES.inventory, DIRECTOR_PERMS));
    expect(sectionTitle).toBe('Tồn kho');
    expect(menu.map((m) => m.label)).toEqual([
      'Tồn kho theo mã vật tư',
      'Tồn theo công cụ dụng cụ',
      'Tồn theo vật tư thu hồi',
      'Tồn theo mã lô',
      'Thẻ kho',
    ]);
    expect(rail.some((r) => r.label === 'Tồn kho')).toBe(true);
  });

  it('SALES: khong thay nhom ton kho (khong stock:view, khong journal:view)', () => {
    // O duong /inventory nhung khong co quyen: khong hien muc nao cua nhom ton kho.
    const atInventory = parse(render(ROUTES.inventory, SALES_PERMS));
    expect(atInventory.menu).toEqual([]);
    expect(atInventory.rail.some((r) => r.label === 'Tồn kho')).toBe(false);

    // O duong khac: van thay menu tong quan.
    const atDashboard = parse(render(ROUTES.dashboard, SALES_PERMS));
    expect(atDashboard.menu.map((m) => m.label)).toEqual(['Tổng quan kho']);
    expect(atDashboard.rail.some((r) => r.label === 'Tồn kho')).toBe(false);
  });

  it('SUPPLIER: chi thay don hang cua minh, khong thay nhom ton kho', () => {
    const atDashboard = parse(render(ROUTES.dashboard, SUPPLIER_PERMS));
    expect(atDashboard.rail.some((r) => r.label === 'Tồn kho')).toBe(false);
    expect(atDashboard.menu.map((m) => m.label)).toEqual(['Tổng quan kho']);
  });

  it('GENERAL_ACCOUNTANT: thay the o nhom "Thiet lap"', () => {
    const { sectionTitle, menu } = parse(render(ROUTES.auditLog, GENERAL_PERMS));
    expect(sectionTitle).toBe('Thiết lập');
    expect(menu.map((m) => m.label)).toEqual([
      'Nhật ký hoạt động',
      'Người dùng & phân quyền',
      'Mela AI beta',
    ]);
  });
});
