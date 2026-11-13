import { describe, it, expect } from 'vitest';
import { getReceiptPermissions } from './receiptPermissions';

describe('Phân quyền phiếu nhập từ tài khoản đăng nhập', () => {
  it('Kế toán kho được lập và ghi nhận phiếu', () => {
    expect(getReceiptPermissions('WAREHOUSE_ACCOUNTANT', [
      'inbound:manage', 'journal:view', 'journal:update', 'journal:cancel',
    ])).toEqual({
      canView: true, canCreate: true, canImport: true, canSaveDraft: true,
      canConfirm: true, canEdit: false, canCancel: false,
    });
  });

  it('Kế toán tổng hợp được xem, sửa và hủy', () => {
    expect(getReceiptPermissions('GENERAL_ACCOUNTANT', [
      'inbound:manage', 'journal:view', 'journal:update', 'journal:cancel',
    ])).toEqual({
      canView: true, canCreate: false, canImport: false, canSaveDraft: false,
      canConfirm: false, canEdit: true, canCancel: true,
    });
  });

  it('Vai trò không tự cấp quyền thao tác', () => {
    expect(getReceiptPermissions('WAREHOUSE_ACCOUNTANT', ['journal:view'])).toMatchObject({
      canView: true, canCreate: false, canImport: false, canConfirm: false,
    });
    expect(getReceiptPermissions('GENERAL_ACCOUNTANT', ['journal:view'])).toMatchObject({
      canView: true, canEdit: false, canCancel: false,
    });
  });

  it('Tài khoản không có quyền chỉ định không được thao tác phiếu nhập', () => {
    expect(getReceiptPermissions('DIRECTOR', [])).toEqual({
      canView: false, canCreate: false, canImport: false, canSaveDraft: false,
      canConfirm: false, canEdit: false, canCancel: false,
    });
  });
});
