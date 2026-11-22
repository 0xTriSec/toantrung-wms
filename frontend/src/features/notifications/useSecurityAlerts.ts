import { useCallback, useEffect, useState } from 'react';
import {
  fetchUnreadSecurityAlerts,
  markAllSecurityAlertsRead,
  markSecurityAlertRead,
  type SecurityAlertItem,
} from './securityAlert.service';

/**
 * Chuông cảnh báo an ninh (chốt BA 22/11/2026).
 * - Chỉ fetch khi enabled (người có quyền user:manage = Kế toán tổng hợp).
 * - Badge = unreadCount do BE đếm (server-side, không dùng localStorage).
 * - Mở chuông KHÔNG tự mark-read (khác chuông reset): KTT bấm từng dòng hoặc "Đánh dấu đã đọc"
 *   thì BE mới chuyển READ — tránh bỏ sót cảnh báo brute-force.
 * - Realtime giống chuông reset: poll 10s + refetch khi focus/chuyển tab, không cần reload hay websocket.
 */
export function useSecurityAlerts(enabled: boolean) {
  const [alerts, setAlerts] = useState<SecurityAlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setAlerts([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    try {
      const { items, unreadCount: total } = await fetchUnreadSecurityAlerts();
      setAlerts(items);
      setUnreadCount(total);
    } catch {
      // Không có quyền / mất mạng: giữ danh sách cũ, không chặn header.
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setAlerts([]);
      setUnreadCount(0);
      return;
    }
    void refresh();
    // Gần realtime giống chuông reset: poll 10s + refetch khi tab focus, không cần websocket.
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

  const markOneRead = useCallback(async (id: string) => {
    try {
      await markSecurityAlertRead(id);
    } catch {
      return;
    }
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await markAllSecurityAlertsRead();
    } catch {
      return;
    }
    setAlerts([]);
    setUnreadCount(0);
  }, []);

  return { alerts, unreadCount, loading, refresh, markOneRead, markAllRead };
}
