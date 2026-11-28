import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchUnreadSecurityAlerts,
  markAllSecurityAlertsRead,
  markSecurityAlertRead,
  type SecurityAlertItem,
} from './securityAlert.service';
import { sameRecords, useStablePolling } from './polling';

/**
 * Chuông cảnh báo an ninh (chốt BA 22/11/2026).
 * - Chỉ fetch khi enabled (người có quyền user:manage = Kế toán tổng hợp).
 * - Badge = unreadCount do BE đếm (server-side, không dùng localStorage).
 * - Mở chuông KHÔNG tự mark-read (khác chuông reset): KTT bấm từng dòng hoặc "Đánh dấu đã đọc"
 *   thì BE mới chuyển READ — tránh bỏ sót cảnh báo brute-force.
 * - Realtime giống chuông reset: poll + refetch khi focus/chuyển tab, không cần reload hay websocket.
 *
 * CHỐNG RUNG GIAO DIỆN: chỉ `setState` khi nội dung thực sự khác (xem `polling.ts`).
 */
export function useSecurityAlerts(enabled: boolean) {
  const [alerts, setAlerts] = useState<SecurityAlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const alertsRef = useRef<SecurityAlertItem[]>([]);
  const unreadRef = useRef(0);

  const applyData = useCallback((items: SecurityAlertItem[], total: number) => {
    // So sánh theo GIÁ TRỊ: API trả object mới ở mỗi lần poll.
    if (!sameRecords(alertsRef.current, items)) {
      alertsRef.current = items;
      setAlerts(items);
    }
    if (unreadRef.current !== total) {
      unreadRef.current = total;
      setUnreadCount(total);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) {
      applyData([], 0);
      return;
    }
    setLoading(true);
    try {
      const { items, unreadCount: total } = await fetchUnreadSecurityAlerts();
      applyData(items, total);
    } catch {
      // Không có quyền / mất mạng: giữ danh sách cũ, không chặn header.
    } finally {
      setLoading(false);
    }
  }, [enabled, applyData]);

  // Poll dùng chung: chỉ chạy khi tab hiển thị, focus/visibility debounce,
  // bỏ qua request đang chạy -> không dồn request, không re-render thừa.
  const poll = useStablePolling(
    enabled,
    async () => {
      const { items, unreadCount: total } = await fetchUnreadSecurityAlerts();
      return { items, total };
    },
    ({ items, total }) => applyData(items, total),
    { intervalMs: 15000, debounceMs: 800 },
  );

  useEffect(() => {
    if (!enabled) {
      applyData([], 0);
      return;
    }
    void refresh();
    return () => {
      /* poll tự dọn trong useStablePolling */
    };
  }, [enabled, refresh, applyData]);

  const markOneRead = useCallback(async (id: string) => {
    try {
      await markSecurityAlertRead(id);
    } catch {
      return;
    }
    applyData(
      alertsRef.current.filter((a) => a.id !== id),
      Math.max(0, unreadRef.current - 1),
    );
  }, [applyData]);

  const markAllRead = useCallback(async () => {
    try {
      await markAllSecurityAlertsRead();
    } catch {
      return;
    }
    applyData([], 0);
  }, [applyData]);

  return { alerts, unreadCount, loading, refresh, markOneRead, markAllRead, poll };
}
