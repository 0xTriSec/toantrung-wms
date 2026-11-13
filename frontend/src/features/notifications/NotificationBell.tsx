import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import { ROUTES } from '../../routes/paths';
import { formatRequestTime } from './notification.types';
import { useResetNotifications } from './useResetNotifications';

interface NotificationBellProps {
  canManageUser: boolean;
  username?: string | null;
}

/**
 * Chuông thông báo yêu cầu quên mật khẩu.
 * - Badge số = số yêu cầu PENDING chưa xem.
 * - Bấm chuông mở dropdown -> tự đánh dấu đã xem -> tắt badge.
 * - Bấm vào từng dòng -> sang trang duyệt yêu cầu.
 */
export default function NotificationBell({ canManageUser, username }: NotificationBellProps) {
  const { notifications, unseenCount, loading, markAllSeen, refresh } = useResetNotifications(
    canManageUser,
    username,
  );
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      // Đã mở ra coi -> tắt badge ngay, giữ danh sách để đọc.
      markAllSeen();
      void refresh();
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

  return (
    <div className="notification-wrap" ref={wrapRef}>
      <button
        className="notification"
        type="button"
        aria-label={unseenCount > 0 ? `Thông báo (${unseenCount} chưa xem)` : 'Thông báo'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <AppIcon name="bell" />
        {unseenCount > 0 && (
          <b className="notification-badge" aria-hidden="true">
            {unseenCount > 99 ? '99+' : unseenCount}
          </b>
        )}
      </button>
      {open && (
        <div className="notification-dropdown" role="menu" aria-label="Thông báo">
          <div className="notification-dropdown-head">
            <b>Thông báo</b>
            <small>
              {canManageUser
                ? notifications.length > 0
                  ? `Bạn có ${notifications.length} thông báo`
                  : 'Không có thông báo mới'
                : 'Thông báo hệ thống'}
            </small>
          </div>
          <div className="notification-list">
            {!canManageUser ? (
              <p className="notification-empty">Chưa có thông báo nào dành cho bạn.</p>
            ) : loading && notifications.length === 0 ? (
              <p className="notification-empty">Đang tải...</p>
            ) : notifications.length === 0 ? (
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
          </div>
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
