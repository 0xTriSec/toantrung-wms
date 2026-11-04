import { describe, it, expect } from 'vitest';

function canSeeMenu(permissions: string[], code: string) {
  return permissions.includes(code);
}

describe('phân quyền menu theo vai trò', () => {
  it('Kế toán tổng hợp thấy menu người dùng', () => {
    expect(canSeeMenu(['user:manage', 'stock:view'], 'user:manage')).toBe(true);
  });
  it('Kế toán kho không thấy menu người dùng', () => {
    expect(canSeeMenu(['stock:view', 'inbound:manage'], 'user:manage')).toBe(false);
  });
  it('Nhà cung cấp chỉ có quyền xem đơn của mình', () => {
    expect(canSeeMenu(['supplier-order:view-own'], 'supplier-order:view-own')).toBe(true);
    expect(canSeeMenu(['supplier-order:view-own'], 'user:manage')).toBe(false);
  });
});
