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
    canCreate: true,
    canImport: true,
    canSaveDraft: true,
    canConfirm: true,
    canEdit: true,
    canCancel: true,
  },
};

export function getReceiptPermissions(role: AccountingRole): ReceiptPermissions {
  return RECEIPT_PERMISSIONS[role];
}

// Ánh xạ cờ phiếu nhập từ mã quyền (resource:action) lấy từ user.permissions.
// Nguồn chuẩn: docs/02-design/authorization-matrix.md + MATRIX trong backend/prisma/seed.ts.
// - canView/canCreate/canImport/canSaveDraft/canConfirm = có inbound:manage
// - canEdit = có journal:update
// - canCancel = có journal:cancel
// Nghiệp vụ xác nhận GENERAL_ACCOUNTANT có toàn quyền phiếu nhập nên 7 cờ đều true.
export function getReceiptPermissionsFromCodes(permissions: string[]): ReceiptPermissions {
  const has = (code: string) => permissions.includes(code);
  const inbound = has('inbound:manage');
  return {
    canView: inbound,
    canCreate: inbound,
    canImport: inbound,
    canSaveDraft: inbound,
    canConfirm: inbound,
    canEdit: has('journal:update'),
    canCancel: has('journal:cancel'),
  };
}

export function useReceiptPermissions() {
  const { user } = useAuth();
  return getReceiptPermissionsFromCodes(user?.permissions ?? []);
}
