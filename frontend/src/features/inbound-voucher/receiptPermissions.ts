import { createContext, useContext } from 'react';

export type AccountingRole =
  | 'warehouse_accountant'
  | 'general_accountant';

export interface ReceiptPermissions {
  canView: boolean;
  canCreate: boolean;
  canImport: boolean;
  canSaveDraft: boolean;
  canConfirm: boolean;
  canEdit: boolean;
  canCancel: boolean;
}

export const RECEIPT_PERMISSIONS: Record<
  AccountingRole,
  ReceiptPermissions
> = {
  warehouse_accountant: {
    canView: true,
    canCreate: true,
    canImport: true,
    canSaveDraft: true,
    canConfirm: true,
    canEdit: false,
    canCancel: false,
  },

  general_accountant: {
    canView: true,
    canCreate: false,
    canImport: false,
    canSaveDraft: false,
    canConfirm: false,
    canEdit: true,
    canCancel: true,
  },
};

// Chỉ dùng để kiểm thử khi chưa có Auth API.
// Sau này thay bằng role từ hệ thống đăng nhập.
export const DEV_ACCOUNTING_ROLE: AccountingRole =
  'warehouse_accountant';

export function getReceiptPermissions(
  role: AccountingRole = DEV_ACCOUNTING_ROLE,
): ReceiptPermissions {
  return RECEIPT_PERMISSIONS[role];
}

export const ReceiptDemoRoleContext = createContext<AccountingRole>(DEV_ACCOUNTING_ROLE);
export function useReceiptPermissions() {
  return getReceiptPermissions(useContext(ReceiptDemoRoleContext));
}
