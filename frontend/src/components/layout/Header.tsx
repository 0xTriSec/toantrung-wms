import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { roleLabel } from '../../features/user-role/roleLabels';
import { ROUTES } from '../../routes/paths';
import { AppIcon } from './AppIcon';
import AiAssistantPanel from '../../features/ai-assistant/AiAssistantPanel';
import { getAiStatus } from '../../features/ai-assistant/aiService';
import NotificationBell from '../../features/notifications/NotificationBell';

export function getInitials(fullName?: string | null): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function Header() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const canManageUser = !!user?.permissions.includes('user:manage');
  const canUseAi = !!user?.permissions.includes('ai:use');
  // Giai đoạn 2 (P0.1): thông báo nội bộ (phiếu xuất bị Giám đốc từ chối) cho
  // Kế toán tổng hợp + Kế toán kho (đều có `outbound:view`).
  const canViewInternal = !!user?.permissions.includes('outbound:view');
  // GĐ2 vá rò rỉ NCC + G2 SALES: ẩn tìm kiếm toàn cục và chuông nội bộ với
  // vai trò giới hạn (NCC chỉ xem đơn mình / SALES chỉ xem phiếu xuất).
  // SALES chỉ có outbound:view nên không có nguồn tìm kiếm toàn cục hay
  // thông báo nội bộ hợp lệ — giống NCC. Vai trò nội bộ (journal/stock/
  // catalog/report/inbound/history/user/outbound ghi-duyệt-xác nhận) giữ nguyên.
  const isRestrictedShell =
    !!user &&
    !user.permissions.some((p) =>
      ['journal:view', 'stock:view', 'stocktake:manage', 'catalog:view', 'report:export', 'outbound:create', 'outbound:approve', 'outbound:confirm', 'inbound:manage', 'history:view', 'user:manage'].includes(p),
    );

  useEffect(() => {
    let cancelled = false;
    if (!canUseAi) {
      setAiReady(false);
      return;
    }
    getAiStatus()
      .then((s) => {
        if (!cancelled) setAiReady(!!s.enabled);
      })
      .catch(() => {
        if (!cancelled) setAiReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canUseAi]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open ]);

  const onLogout = async () => {
    setOpen(false);
    await logout();
    nav(ROUTES.login);
  };

  return (
    <>
      <header className="topbar topbar--no-brand">
        <div className="top-actions">
          {!isRestrictedShell && (
          <div className="header-search">
            <AppIcon name="search" size={16} />
            <input aria-label="Tìm kiếm" placeholder="Tìm vật tư, chứng từ, mã lô..." />
            <kbd>Ctrl K</kbd>
          </div>
          )}
          {canUseAi && aiReady && (
            <button
              type="button"
              className="btn btn-primary ai-toggle"
              aria-label="Mela AI beta"
              onClick={() => setAiOpen((v) => !v)}
            >
              Mela AI beta
            </button>
          )}
          {!isRestrictedShell && (
          <NotificationBell canManageUser={canManageUser} username={user?.username} canViewInternal={canViewInternal} />
          )}
          <div className="user-menu-wrap" ref={wrapRef}>
            <button
              type="button"
              className="user-summary"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label="Tài khoản người dùng"
              onClick={() => setOpen((v) => !v)}
            >
              <span aria-hidden="true">{getInitials(user?.fullName)}</span>
              <div><b>{user?.fullName ?? 'Chưa đăng nhập'}</b><small>{user ? roleLabel(user.role) : 'Vui lòng đăng nhập'}</small></div>
              <span aria-hidden="true">⌄</span>
            </button>
            {open && (
              <div className="user-dropdown" role="menu" aria-label="Menu tài khoản">
                <div className="user-dropdown-head">
                  <b>{user?.fullName ?? 'Chưa đăng nhập'}</b>
                  {user && <small>@{user.username} · {roleLabel(user.role)}</small>}
                </div>
                {canManageUser && (
                  <Link role="menuitem" to={ROUTES.userPermissions} onClick={() => setOpen(false)}>
                    Người dùng &amp; phân quyền
                  </Link>
                )}
                <Link role="menuitem" to={ROUTES.changePassword} onClick={() => setOpen(false)}>
                  Đổi mật khẩu
                </Link>
                <button type="button" role="menuitem" className="danger" onClick={() => void onLogout()}>
                  Đăng xuất
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      {aiOpen && canUseAi && aiReady && (
        <div className="ai-drawer" role="dialog" aria-label="Mela AI beta">
          <AiAssistantPanel onClose={() => setAiOpen(false)} />
        </div>
      )}
    </>
  );
}
