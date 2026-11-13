import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPendingResetRequests } from './resetNotification.service';
import {
  getUnseen,
  loadSeenIds,
  mergeSeenIds,
  saveSeenIds,
  type ResetNotification,
} from './notification.types';

interface UseResetNotificationsResult {
  notifications: ResetNotification[];
  unseenCount: number;
  unseen: ResetNotification[];
  loading: boolean;
  refresh: () => Promise<void>;
  markAllSeen: () => void;
}

/**
 * Hook chuông quên mật khẩu.
 * - Chỉ fetch khi enabled (người có quyền user:manage).
 * - Badge = số yêu cầu PENDING chưa xem (so theo id, bền theo từng username trong localStorage).
 * - Bấm mở chuông -> gọi markAllSeen() để tự tắt badge.
 * - Poll lại mỗi 10s + refetch khi focus/chuyển tab để gần realtime mà không cần reload.
 */
export function useResetNotifications(enabled: boolean, username?: string | null): UseResetNotificationsResult {
  const [notifications, setNotifications] = useState<ResetNotification[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>(() => loadSeenIds(username));
  const [loading, setLoading] = useState(false);
  const usernameRef = useRef(username);
  usernameRef.current = username;

  // Đổi tài khoản -> nạp lại danh sách đã xem của tài khoản đó.
  useEffect(() => {
    setSeenIds(loadSeenIds(username));
  }, [username]);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchPendingResetRequests();
      setNotifications(rows);
    } catch {
      // Không có quyền / mất mạng: giữ danh sách cũ, không chặn header.
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setNotifications([]);
      return;
    }
    void refresh();
    // Gần realtime mà không cần websocket: poll 10s + refetch khi tab focus.
    const timer = setInterval(() => {
      void refresh();
    }, 10000);
    const onFocus = () => {
      void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, refresh]);

  const markAllSeen = useCallback(() => {
    setNotifications((prev) => {
      if (prev.length === 0) return prev;
      setSeenIds((prevSeen) => {
        const merged = mergeSeenIds(prevSeen, prev.map((n) => n.id));
        saveSeenIds(usernameRef.current, merged);
        return merged;
      });
      return prev;
    });
  }, []);

  const unseen = getUnseen(notifications, seenIds);

  return {
    notifications,
    unseenCount: unseen.length,
    unseen,
    loading,
    refresh,
    markAllSeen,
  };
}
