import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import { ROUTES } from '../../routes/paths';
import { formatRequestTime } from './notification.types';
import { useResetNotifications } from './useResetNotifications';
import { useSecurityAlerts } from './useSecurityAlerts';
import { formatAlertTime, ipKindLabel } from './securityAlert.service';

interface NotificationBellProps {
  canManageUser: boolean;
  username?: string | null;
}

/**
 * Chuông thông báo (Kế toán tổng hợp).
 * - Phần yêu cầu quên mật khẩu: giữ nguyên hành vi cũ (badge localStorage, mở ra tự tắt badge).
 * - Phần cảnh báo an ninh đăng nhập thất bại theo IP: badge = unreadCount do BE đếm,
 *   mở chuông KHÔNG tự mark-read; bấm từng dòng hoặc "Đánh dấu đã đọc" mới gọi BE.
 * - Chỉ người có quyền user:manage (GENERAL_ACCOUNTANT) mới fetch/hiển thị; vai trò khác
 *   thấy "Chưa có thông báo nào dành cho bạn" như cũ, không lộ dữ liệu.
 */
export default function NotificationBell({ canManageUser, username }: NotificationBellProps) {
  const { notifications, unseenCount, loading, markAllSeen, refresh } = useResetNotifications(
    canManageUser,
    username,
  );
  const {
    alerts,
    unreadCount: alertUnread,
    loading: alertLoading,
    refresh: refreshAlerts,
    markOneRead,
    markAllRead,
  } = useSecurityAlerts(canManageUser);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  const totalBadge = unseenCount + alertUnread;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      // Giữ hành vi cũ cho chuông reset: mở ra coi -> tắt badge ngay.
      markAllSeen();
      void refresh();
      // Cảnh báo an ninh: chỉ refresh, KHÔNG tự đánh dấu đã đọc để tránh bỏ sót brute-force.
      void refreshAlerts();
    }
  };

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

  const goToRequests = () => {
    setOpen(false);
    nav(`${ROUTES.userPermissions}?tab=reset-requests`);
  };

  const goToLoginHistory = async (alertId: string) => {
    await markOneRead(alertId);
    setOpen(false);
    nav(`${ROUTES.userPermissions}?tab=login-history`);
  };

  const handleMarkAllAlerts = async () => {
    await markAllRead();
    void refreshAlerts();
  };

  return (
    <div className="notification-wrap" ref={wrapRef}>
      <button
        className="notification"
        type="button"
        aria-label={totalBadge > 0 ? `Thông báo (${totalBadge} chưa xem)` : 'Thông báo'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <AppIcon name="bell" />
        {totalBadge > 0 && (
          <b className="notification-badge" aria-hidden="true">
            {totalBadge > 99 ? '99+' : totalBadge}
          </b>
        )}
      </button>
      {open && (
        <div className="notification-dropdown" role="menu" aria-label="Thông báo">
          <div className="notification-dropdown-head">
            <b>Thông báo</b>
            <small>
              {canManageUser
                ? alerts.length > 0 || notifications.length > 0
                  ? `Bạn có ${alerts.length + notifications.length} thông báo`
                  : 'Không có thông báo mới'
                : 'Thông báo hệ thống'}
            </small>
          </div>
          <div className="notification-list">
            {!canManageUser ? (
              <p className="notification-empty">Chưa có thông báo nào dành cho bạn.</p>
            ) : (
              <>
                {alertLoading && alerts.length === 0 ? (
                  <p className="notification-empty">Đang tải cảnh báo...</p>
                ) : (
                  alerts.map((a) => (
                    <button
                      key={`alert-${a.id}`}
                      type="button"
                      role="menuitem"
                      className="notification-item"
                      onClick={() => void goToLoginHistory(a.id)}
                      title="Bấm để đánh dấu đã đọc và xem lịch sử đăng nhập"
                    >
                      <span className="notification-item-dot" aria-hidden="true" />
                      <span className="notification-item-body">
                        <b>Cảnh báo đăng nhập thất bại · {a.ip}</b>
                        <small>
                          {a.failureCount} lần thất bại / {a.windowMinutes} phút · {formatAlertTime(a.lastSeenAt)}
                        </small>
                        {ipKindLabel(a.ipKind) && <small>{ipKindLabel(a.ipKind)}</small>}
                        {a.usernames.length > 0 && (
                          <small>Tài khoản: {a.usernames.slice(0, 3).join(', ')}{a.usernames.length > 3 ? ` +${a.usernames.length - 3}` : ''}</small>
                        )}
                      </span>
                    </button>
                  ))
                )}
                {loading && notifications.length === 0 && alerts.length === 0 ? (
                  <p className="notification-empty">Đang tải...</p>
                ) : notifications.length === 0 && alerts.length === 0 ? (
                  <p className="notification-empty">Chưa có thông báo nào.</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      role="menuitem"
                      className="notification-item"
                      onClick={goToRequests}
                    >
                      <span className="notification-item-dot" aria-hidden="true" />
                      <span className="notification-item-body">
                        <b>{n.username}</b>
                        <small>Yêu cầu cấp lại mật khẩu · {formatRequestTime(n.requestedAt)}</small>
                      </span>
                    </button>
                  ))
                )}
              </>
            )}
          </div>
          {canManageUser && alerts.length > 0 && (
            <button type="button" className="notification-footer" onClick={() => void handleMarkAllAlerts()}>
              Đánh dấu đã đọc toàn bộ cảnh báo
            </button>
          )}
          {canManageUser && notifications.length > 0 && (
            <button type="button" className="notification-footer" onClick={goToRequests}>
              Xem và duyệt yêu cầu
            </button>
          )}
        </div>
      )}
    </div>
  );
}
