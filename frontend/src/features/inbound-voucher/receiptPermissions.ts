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

export function getReceiptPermissions(
  role: string | undefined,
  permissions: readonly string[],
): ReceiptPermissions {
  const canManageInbound = permissions.includes('inbound:manage');
  const canReceive = role === 'WAREHOUSE_ACCOUNTANT' && canManageInbound;
  const canManageDocuments = role === 'GENERAL_ACCOUNTANT';

  return {
    canView: canManageInbound || permissions.includes('journal:view'),
    canCreate: canReceive,
    canImport: canReceive,
    canSaveDraft: canReceive,
    canConfirm: canReceive,
    canEdit: canManageDocuments && permissions.includes('journal:update'),
    canCancel: canManageDocuments && permissions.includes('journal:cancel'),
  };
}

export function useReceiptPermissions(): ReceiptPermissions {
  const { user } = useAuth();
  return getReceiptPermissions(user?.role, user?.permissions ?? []);
}
