import { describe, it, expect } from 'vitest';
import {
  getReceiptPermissions,
  getReceiptPermissionsFromCodes,
} from './receiptPermissions';

// Permissions lấy nguyên văn MATRIX trong backend/prisma/seed.ts.
const SEED_MATRIX: Record<string, string[]> = {
  WAREHOUSE_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'],
  GENERAL_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','outbound:approve','journal:view','journal:update','journal:cancel','history:view','stock:view','stocktake:manage','stocktake:approve','recovery:manage','ccdc:manage','costing:adjust','report:export','user:manage','ai:use'],
  DIRECTOR: ['outbound:view','outbound:approve','stock:view','report:export'],
  SALES: ['outbound:view'],
  SUPPLIER: ['supplier-order:view-own'],
};

describe('receiptPermissions từ mã quyền seed', () => {
  it('WAREHOUSE: 5 cờ inbound true, sửa false; hủy true (tự hủy DRAFT của mình — Phase 2)', () => {
    expect(getReceiptPermissionsFromCodes(SEED_MATRIX.WAREHOUSE_ACCOUNTANT)).toEqual({
      canView: true, canCreate: true, canImport: true, canSaveDraft: true,
      canConfirm: true, canEdit: false, canCancel: true,
    });
  });

  it('GENERAL: toàn quyền phiếu nhập (theo bảng chuẩn)', () => {
    expect(getReceiptPermissionsFromCodes(SEED_MATRIX.GENERAL_ACCOUNTANT)).toEqual({
      canView: true, canCreate: true, canImport: true, canSaveDraft: true,
      canConfirm: true, canEdit: true, canCancel: true,
    });
  });

  it('DIRECTOR/SALES/SUPPLIER: không có quyền thao tác phiếu nhập', () => {
    for (const role of ['DIRECTOR', 'SALES', 'SUPPLIER'] as const) {
      expect(getReceiptPermissionsFromCodes(SEED_MATRIX[role]), role).toEqual({
        canView: false, canCreate: false, canImport: false, canSaveDraft: false,
        canConfirm: false, canEdit: false, canCancel: false,
      });
    }
  });

  it('hàm mới cho kết quả GIỐNG hàm cũ ở 2 vai trò đã có', () => {
    expect(getReceiptPermissionsFromCodes(SEED_MATRIX.WAREHOUSE_ACCOUNTANT)).toEqual(
      getReceiptPermissions('warehouse_accountant'),
    );
    expect(getReceiptPermissionsFromCodes(SEED_MATRIX.GENERAL_ACCOUNTANT)).toEqual(
      getReceiptPermissions('general_accountant'),
    );
  });
});
