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
