import { useAuth } from '../auth/AuthContext';

export interface ReceiptPermissions {
  canView: boolean;
  canCreate: boolean;
  canImport: boolean;
  canSaveDraft: boolean;
  canConfirm: boolean;
  canEdit: boolean;
  canCancel: boolean;
}

/**
 * Ánh xạ quyền do Authentication trả về sang thao tác giao diện Nhập kho.
 * Frontend không tự quyết định quyền dựa trên tên vai trò.
 */
export function getReceiptPermissions(permissions: string[]): ReceiptPermissions {
  const canManageInbound = permissions.includes('inbound:manage');
  const canViewJournal = permissions.includes('journal:view');

  return {
    canView: canManageInbound || canViewJournal,
    canCreate: canManageInbound,
    canImport: canManageInbound,
    canSaveDraft: canManageInbound,
    canConfirm: canManageInbound,
    canEdit: permissions.includes('journal:update'),
    canCancel: permissions.includes('journal:cancel'),
  };
}

export function useReceiptPermissions(): ReceiptPermissions {
  const { user } = useAuth();
  return getReceiptPermissions(user?.permissions ?? []);
}
