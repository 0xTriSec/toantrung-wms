import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth, usePermission } from './AuthContext';
import { ROUTES } from '../../routes/paths';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>;
  if (!user) return <Navigate to={ROUTES.login} replace />;
  if (user.mustChangePassword && window.location.pathname !== ROUTES.changePassword) {
    return <Navigate to={ROUTES.changePassword} replace />;
  }
  return <>{children}</>;
}

export function RequirePermission({ code, children }: { code: string; children: ReactNode }) {
  const ok = usePermission(code);
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>;
  if (!user) return <Navigate to={ROUTES.login} replace />;
  if (!ok) return <Navigate to={ROUTES.forbidden} replace />;
  return <>{children}</>;
}

/**
 * GĐ2 vá rò rỉ NCC: cho phép tuyến khi user có ÍT NHẤT một quyền trong danh sách.
 * Dùng cho Dashboard (tổng hợp nhiều nguồn) — NCC chỉ có supplier-order:view-own
 * nên bị chặn về /403, không bao giờ thấy khung trang nội bộ.
 */
export function RequireAnyPermissions({ codes, children }: { codes: string[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>;
  if (!user) return <Navigate to={ROUTES.login} replace />;
  const ok = codes.some((c) => user.permissions.includes(c));
  if (!ok) return <Navigate to={ROUTES.forbidden} replace />;
  return <>{children}</>;
}

/** Quyền dữ liệu mà Dashboard tổng hợp (G2 SALES: bo outbound:view de SALES chi-xem khong lot vao Tong quan; KTT/KTK/GD van thay vi con journal/stock/catalog/report). */
export const DASHBOARD_PERMISSIONS = [
  'journal:view',
  'stock:view',
  'stocktake:manage',
  'catalog:view',
  'report:export',
];
