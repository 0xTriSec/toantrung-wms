import { describe, expect, it } from 'vitest';
import { ROUTES } from '../../routes/paths';
import { defaultRouteForUser } from './defaultRoute';

describe('defaultRouteForUser', () => {
  it('đưa kế toán kho có quyền xem nhật ký vào Nhật ký nhập – xuất', () => {
    expect(defaultRouteForUser({
      role: 'WAREHOUSE_ACCOUNTANT',
      permissions: ['journal:view'],
    })).toBe(ROUTES.journal);
  });

  it('đưa kế toán tổng hợp có quyền xem nhật ký vào Nhật ký nhập – xuất', () => {
    expect(defaultRouteForUser({
      role: 'GENERAL_ACCOUNTANT',
      permissions: ['journal:view'],
    })).toBe(ROUTES.journal);
  });

  it('không chuyển vai trò khác hoặc người thiếu quyền sang nhật ký', () => {
    expect(defaultRouteForUser({
      role: 'SALES',
      permissions: ['journal:view'],
    })).toBe(ROUTES.dashboard);
    expect(defaultRouteForUser({
      role: 'WAREHOUSE_ACCOUNTANT',
      permissions: [],
    })).toBe(ROUTES.dashboard);
  });
});
