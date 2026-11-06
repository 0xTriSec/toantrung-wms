import { useAuth } from '../auth/AuthContext';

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

export function getReceiptPermissions(role: AccountingRole): ReceiptPermissions {
  return RECEIPT_PERMISSIONS[role];
}

export function useReceiptPermissions() {
  const { user } = useAuth();
  if (user?.role === 'WAREHOUSE_ACCOUNTANT') return getReceiptPermissions('warehouse_accountant');
  if (user?.role === 'GENERAL_ACCOUNTANT') return getReceiptPermissions('general_accountant');
  return {
    canView: false, canCreate: false, canImport: false, canSaveDraft: false,
    canConfirm: false, canEdit: false, canCancel: false,
  };
}
