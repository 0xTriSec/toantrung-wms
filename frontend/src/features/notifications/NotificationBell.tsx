import { memo, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import { ROUTES } from '../../routes/paths';
import { formatRequestTime } from './notification.types';
import { useResetNotifications } from './useResetNotifications';
import { useSecurityAlerts } from './useSecurityAlerts';
import { useInternalNotifications } from './useInternalNotifications';
import { formatAlertTime, ipKindLabel } from './securityAlert.service';
import { formatNotificationTime } from './internalNotification.service';

interface NotificationBellProps {
  canManageUser: boolean;
  username?: string | null;
  /**
   * Có xem được thông báo nội bộ (phiếu xuất bị từ chối) hay không.
   * Kế toán tổng hợp và Kế toán kho đều có `outbound:view` -> nhận thông báo.
   */
  canViewInternal?: boolean;
}

/**
 * Badge số thông báo chưa xem — tách riêng + `memo`.
 *
 * Lý do tách: badge là phần DUY NHẤT thay đổi khi có thông báo mới. Nếu để
 * chung trong `NotificationBell`, mỗi lần poll có dữ liệu mới sẽ kéo theo
 * render lại toàn bộ dropdown (danh sách thông báo, cảnh báo, yêu cầu quên
 * mật khẩu) -> giao diện "dựt". Với `memo`, chỉ badge được vẽ lại.
 */
const BellBadge = memo(function BellBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <b className="notification-badge" aria-hidden="true">
      {count > 99 ? '99+' : count}
    </b>
  );
});

/**
 * Chuông thông báo.
 * - Phần yêu cầu quên mật khẩu: giữ nguyên hành vi cũ (badge localStorage, mở ra tự tắt badge).
 * - Phần cảnh báo an ninh đăng nhập thất bại theo IP: badge = unreadCount do BE đếm,
 *   mở chuông KHÔNG tự mark-read; bấm từng dòng hoặc "Đánh dấu đã đọc" mới gọi BE.
 * - Phần thông báo nội bộ (Giai đoạn 2 P0.1): Giám đốc từ chối phiếu xuất ->
 *   Kế toán tổng hợp + Kế toán kho thấy lý do từ chối ngay trên chuông.
 * - Chỉ người có quyền user:manage (GENERAL_ACCOUNTANT) mới fetch/hiển thị yêu cầu
 *   quên mật khẩu và cảnh báo an ninh; vai trò khác không lộ dữ liệu đó.
 */
export default function NotificationBell({
  canManageUser,
  username,
  canViewInternal = false,
}: NotificationBellProps) {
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
  const {
    notifications: internalNotifications,
    unreadCount: internalUnread,
    loading: internalLoading,
    refresh: refreshInternal,
    markOneRead: markInternalOneRead,
    markAllRead: markInternalAllRead,
  } = useInternalNotifications(canViewInternal);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  const totalBadge = unseenCount + alertUnread + internalUnread;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      // Giữ hành vi cũ cho chuông reset: mở ra coi -> tắt badge ngay.
      markAllSeen();
      void refresh();
      // Cảnh báo an ninh: chỉ refresh, KHÔNG tự đánh dấu đã đọc để tránh bỏ sót brute-force.
      void refreshAlerts();
      // Thông báo nội bộ: chỉ refresh, KHÔNG tự đánh dấu đã đọc (giữ badge tới khi bấm từng dòng).
      void refreshInternal();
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

  const handleMarkAllInternal = async () => {
    await markInternalAllRead();
    void refreshInternal();
  };

  /** Bấm 1 thông báo phiếu xuất bị từ chối -> đánh dấu đã đọc và mở trang xuất kho. */
  const goToOutboundRejected = async (id: string) => {
    await markInternalOneRead(id);
    setOpen(false);
    nav(ROUTES.outbound);
  };

  const totalCount =
    alerts.length + notifications.length + internalNotifications.length;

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
        <BellBadge count={totalBadge} />
      </button>
      {open && (
        <div className="notification-dropdown" role="menu" aria-label="Thông báo">
          <div className="notification-dropdown-head">
            <b>Thông báo</b>
            <small>
              {totalCount > 0
                ? `Bạn có ${totalCount} thông báo`
                : canManageUser || canViewInternal
                  ? 'Không có thông báo mới'
                  : 'Thông báo hệ thống'}
            </small>
          </div>
          <div className="notification-list">
            {/* Thông báo nội bộ: phiếu xuất bị Giám đốc từ chối (KTT + KHO). */}
            {canViewInternal && internalNotifications.map((n) => (
              <button
                key={`internal-${n.id}`}
                type="button"
                role="menuitem"
                className="notification-item"
                onClick={() => void goToOutboundRejected(n.id)}
                title="Bấm để đánh dấu đã đọc và xem danh sách phiếu xuất"
              >
                <span className="notification-item-dot" aria-hidden="true" />
                <span className="notification-item-body">
                  <b>{n.title}</b>
                  {n.reason && <small>Lý do từ chối: {n.reason}</small>}
                  <small>{formatNotificationTime(n.createdAt)}</small>
                </span>
              </button>
            ))}
            {canViewInternal && internalLoading && internalNotifications.length === 0 && (
              <p className="notification-empty">Đang tải thông báo phiếu xuất...</p>
            )}
            {!canManageUser && !canViewInternal ? (
              <p className="notification-empty">Chưa có thông báo nào dành cho bạn.</p>
            ) : canManageUser ? (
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
            ) : null}
          </div>
          {canViewInternal && internalNotifications.length > 0 && (
            <button type="button" className="notification-footer" onClick={() => void handleMarkAllInternal()}>
              Đánh dấu đã đọc toàn bộ thông báo phiếu xuất
            </button>
          )}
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
