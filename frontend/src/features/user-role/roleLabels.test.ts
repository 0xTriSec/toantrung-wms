import { describe, it, expect } from 'vitest';
import { ROLE_LABELS, STATUS_LABELS, ROLE_CODES, ACCOUNT_STATUSES, isSensitiveRole, roleLabel, statusLabel } from './roleLabels';

describe('roleLabels (2B: tên tiếng Việt, ô lý do/mật khẩu)', () => {
  it('ánh xạ đủ 5 vai trò và 3 trạng thái', () => {
    expect(ROLE_CODES).toHaveLength(5);
    expect(ACCOUNT_STATUSES).toEqual(['ACTIVE', 'LOCKED', 'DISABLED']);
    expect(roleLabel('WAREHOUSE_ACCOUNTANT')).toBe('Kế toán kho');
    expect(roleLabel('GENERAL_ACCOUNTANT')).toBe('Kế toán tổng hợp');
    expect(roleLabel('DIRECTOR')).toBe('Giám đốc');
    expect(roleLabel('SALES')).toBe('Bộ phận kinh doanh');
    expect(roleLabel('SUPPLIER')).toBe('Nhà cung cấp');
    expect(statusLabel('ACTIVE')).toBe('Đang hoạt động');
    expect(statusLabel('LOCKED')).toBe('Đã khóa');
    expect(statusLabel('DISABLED')).toBe('Ngừng sử dụng');
  });

  it('logic hiện ô lý do và mật khẩu xác nhận', () => {
    // Đổi vai trò -> hiện ô lý do; vai trò cũ/mới nhạy cảm -> hiện ô mật khẩu
    const isRoleChanged = (from?: string, to?: string) => !!to && !!from && to !== from;
    const needStepUp = (from?: string, to?: string) =>
      isRoleChanged(from, to) && (isSensitiveRole(from) || isSensitiveRole(to));
    expect(isRoleChanged('SALES', 'DIRECTOR')).toBe(true);
    expect(isRoleChanged('SALES', 'SALES')).toBe(false);
    expect(needStepUp('SALES', 'DIRECTOR')).toBe(true);
    expect(needStepUp('SALES', 'WAREHOUSE_ACCOUNTANT')).toBe(false);
    expect(needStepUp('GENERAL_ACCOUNTANT', 'SALES')).toBe(true);
  });

  it('mã lạ giữ nguyên để dễ phát hiện thiếu ánh xạ', () => {
    expect(roleLabel('ROLE_MOI')).toBe('ROLE_MOI');
    expect(statusLabel('TRANG_THAI_MOI')).toBe('TRANG_THAI_MOI');
  });

  it('ROLE_LABELS và STATUS_LABELS khớp bảng thiết kế', () => {
    expect(ROLE_LABELS).toMatchObject({
      WAREHOUSE_ACCOUNTANT: 'Kế toán kho',
      GENERAL_ACCOUNTANT: 'Kế toán tổng hợp',
    });
    expect(STATUS_LABELS).toMatchObject({ ACTIVE: 'Đang hoạt động' });
  });
});
