import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPendingResetRequests } from './resetNotification.service';
import {
  getUnseen,
  loadSeenIds,
  mergeSeenIds,
  saveSeenIds,
  type ResetNotification,
} from './notification.types';
import { sameRecords, useStablePolling } from './polling';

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
 * - Poll lại định kỳ + refetch khi focus/chuyển tab để gần realtime mà không cần reload.
 *
 * CHỐNG RUNG GIAO DIỆN: chỉ `setState` khi nội dung thực sự khác (xem `polling.ts`).
 */
export function useResetNotifications(enabled: boolean, username?: string | null): UseResetNotificationsResult {
  const [notifications, setNotifications] = useState<ResetNotification[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>(() => loadSeenIds(username));
  const [loading, setLoading] = useState(false);
  const usernameRef = useRef(username);
  usernameRef.current = username;
  const notificationsRef = useRef<ResetNotification[]>([]);

  // Đổi tài khoản -> nạp lại danh sách đã xem của tài khoản đó.
  useEffect(() => {
    setSeenIds(loadSeenIds(username));
  }, [username]);

  const applyData = useCallback((rows: ResetNotification[]) => {
    // So sánh theo GIÁ TRỊ: API trả object mới ở mỗi lần poll.
    if (!sameRecords(notificationsRef.current, rows)) {
      notificationsRef.current = rows;
      setNotifications(rows);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) {
      applyData([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchPendingResetRequests();
      applyData(rows);
    } catch {
      // Không có quyền / mất mạng: giữ danh sách cũ, không chặn header.
    } finally {
      setLoading(false);
    }
  }, [enabled, applyData]);

  // Poll dùng chung: chỉ chạy khi tab hiển thị, focus/visibility debounce,
  // bỏ qua request đang chạy -> không dồn request, không re-render thừa.
  useStablePolling(
    enabled,
    async () => fetchPendingResetRequests(),
    applyData,
    { intervalMs: 20000, debounceMs: 800 },
  );

  useEffect(() => {
    if (!enabled) {
      applyData([]);
      return;
    }
    void refresh();
    return () => {
      /* poll tự dọn trong useStablePolling */
    };
  }, [enabled, refresh, applyData]);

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
