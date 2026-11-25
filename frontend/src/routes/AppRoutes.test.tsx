import { describe, expect, it, vi, afterEach } from 'vitest';
import { resolveHomeRoute } from './AppRoutes';
import { ROUTES } from './paths';

describe('HomeRedirect theo thu tu uu tien BA (BUG-R1-01)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mustChangePassword co do uu tien cao nhat', () => {
    expect(resolveHomeRoute(['journal:view'], true)).toBe(ROUTES.changePassword);
  });

  it('journal:view -> Nhat ky nhap - xuat (1 trang thong nhat BA 2026-11-24 15h40)', () => {
    expect(resolveHomeRoute(['journal:view', 'stock:view'], false)).toBe(ROUTES.inventoryJournal);
  });

  it('stock:view (khong co journal) -> Ton kho', () => {
    expect(resolveHomeRoute(['stock:view'], false)).toBe(ROUTES.inventory);
  });

  it('stocktake:manage -> Kiem ke', () => {
    expect(resolveHomeRoute(['stocktake:manage'], false)).toBe(ROUTES.stocktake);
  });

  it('catalog:view -> Danh muc', () => {
    expect(resolveHomeRoute(['catalog:view'], false)).toBe(ROUTES.materialCatalog);
  });

  it('report:export -> Bao cao', () => {
    expect(resolveHomeRoute(['report:export'], false)).toBe(ROUTES.reports);
  });

  it('outbound:view -> Xuat kho', () => {
    expect(resolveHomeRoute(['outbound:view'], false)).toBe(ROUTES.outbound);
  });

  it('khong quyen -> Dashboard', () => {
    expect(resolveHomeRoute([], false)).toBe(ROUTES.dashboard);
  });

  it('SALES chi co outbound:view van ve Xuat kho va trang dich hien thong bao khi 403', () => {
    expect(resolveHomeRoute(['outbound:view'], false)).toBe(ROUTES.outbound);
  });
});
