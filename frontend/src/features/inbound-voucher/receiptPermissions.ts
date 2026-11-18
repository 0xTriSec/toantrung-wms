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

// Bảng quyền theo vai trò (giữ tương thích với test cũ).
// Nguồn chuẩn: docs/02-design/authorization-matrix.md + MATRIX trong backend/prisma/seed.ts.
// GENERAL_ACCOUNTANT có inbound:manage + journal:update + journal:cancel nên toàn quyền.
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
    canCancel: true,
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

/**
 * Ánh xạ quyền do Authentication trả về sang thao tác giao diện Nhập kho.
 * Frontend không tự quyết định quyền dựa trên tên vai trò.
 * - canView/canCreate/canImport/canSaveDraft/canConfirm = có inbound:manage
 *   (canView thêm journal:view để người chỉ xem nhật ký vẫn thấy danh sách)
 * - canEdit = có journal:update
 * - canCancel = có journal:cancel (KTT, hủy mọi DRAFT) HOẶC có inbound:manage
 *   (KHO, chỉ tự hủy DRAFT do mình tạo — backend kiểm tra quyền sở hữu cuối cùng)
 * Giữ overload với tên vai trò cũ để test cũ vẫn chạy.
 */
export function getReceiptPermissions(permissions: string[]): ReceiptPermissions;
export function getReceiptPermissions(role: AccountingRole): ReceiptPermissions;
export function getReceiptPermissions(arg: string[] | AccountingRole): ReceiptPermissions {
  if (Array.isArray(arg)) {
    return getReceiptPermissionsFromCodes(arg);
  }
  return RECEIPT_PERMISSIONS[arg];
}

// Ánh xạ cờ phiếu nhập từ mã quyền (resource:action) lấy từ user.permissions.
export function getReceiptPermissionsFromCodes(permissions: string[]): ReceiptPermissions {
  const has = (code: string) => permissions.includes(code);
  const canManageInbound = has('inbound:manage');
  const canViewJournal = has('journal:view');
  return {
    canView: canManageInbound || canViewJournal,
    canCreate: canManageInbound,
    canImport: canManageInbound,
    canSaveDraft: canManageInbound,
    canConfirm: canManageInbound,
    canEdit: has('journal:update'),
    canCancel: has('journal:cancel') || canManageInbound,
  };
}

export function useReceiptPermissions(): ReceiptPermissions {
  const { user } = useAuth();
  return getReceiptPermissionsFromCodes(user?.permissions ?? []);
}
