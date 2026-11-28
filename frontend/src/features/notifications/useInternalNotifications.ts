import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchInternalNotifications,
  markAllInternalNotificationsRead,
  markInternalNotificationRead,
  type InternalNotificationItem,
} from './internalNotification.service';
import { subscribeInventoryChanged } from '../inventory/inventoryRealtime';
import { sameRecords, useStablePolling } from './polling';

/**
 * Chuông thông báo nội bộ — Giai đoạn 2 (P0.1).
 *
 * - Badge = `unreadCount` do BE đếm (server-side), không dùng localStorage.
 * - Realtime: BroadcastChannel/CustomEvent `outbound-changed` (Giám đốc từ chối
 *   ở tab khác -> tab này refresh ngay) + poll + refetch khi focus/đổi tab.
 * - Chỉ các vai trò được BE cho phép đọc (`outbound:view`) mới có dữ liệu;
 *   người khác thấy danh sách rỗng, không lộ thông báo của người khác.
 *
 * CHỐNG RUNG GIAO DIỆN: dữ liệu mới chỉ được đẩy vào state khi **nội dung thực
 * sự khác** (`sameArray`). Nếu không, mỗi lần poll sẽ tạo mảng mới -> React
 * re-render toàn bộ Header/chuông dù không có gì thay đổi -> giao diện "dựt".
 */
export function useInternalNotifications(enabled: boolean) {
  const [notifications, setNotifications] = useState<InternalNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  // Giữ danh sách hiện tại trong ref để so sánh nội dung (không so sánh identity).
  const notificationsRef = useRef<InternalNotificationItem[]>([]);
  const unreadRef = useRef(0);

  const applyData = useCallback(
    (items: InternalNotificationItem[], total: number) => {
      // Chỉ setState khi nội dung thực sự khác -> React bỏ qua lần render.
      // So sánh theo GIÁ TRỊ (id/type/title/reason/status/createdAt) vì API trả
      // về object mới ở mỗi lần poll.
      if (!sameRecords(notificationsRef.current, items)) {
        notificationsRef.current = items;
        setNotifications(items);
      }
      if (unreadRef.current !== total) {
        unreadRef.current = total;
        setUnreadCount(total);
      }
    },
    [],
  );

  const refresh = useCallback(async () => {
    if (!enabled) {
      applyData([], 0);
      return;
    }
    setLoading(true);
    try {
      const { items, unreadCount: total } = await fetchInternalNotifications();
      applyData(items, total);
    } catch {
      // Không có quyền / mất mạng: giữ danh sách cũ, không chặn header.
    } finally {
      setLoading(false);
    }
  }, [enabled, applyData]);

  // Poll dùng chung: chỉ chạy khi tab đang hiển thị, focus/visibility được
  // debounce (không bắn một loạt request), và bỏ qua request đang chạy.
  const poll = useStablePolling(
    enabled,
    async () => {
      const { items, unreadCount: total } = await fetchInternalNotifications();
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
    // Realtime cross-tab: Giám đốc từ chối phiếu -> tab KTT/KHO refresh ngay.
    // Dùng cờ "đang xử lý" để không dồn request khi nhiều sự kiện về cùng lúc.
    let pending = false;
    const unsubscribe = subscribeInventoryChanged(() => {
      if (pending) return;
      pending = true;
      void poll().finally(() => {
        pending = false;
      });
    });
    return () => {
      unsubscribe();
    };
  }, [enabled, refresh, poll, applyData]);

  const markOneRead = useCallback(async (id: string) => {
    try {
      await markInternalNotificationRead(id);
    } catch {
      return;
    }
    const next = notificationsRef.current.filter((n) => n.id !== id);
    applyData(next, Math.max(0, unreadRef.current - 1));
  }, [applyData]);

  const markAllRead = useCallback(async () => {
    try {
      await markAllInternalNotificationsRead();
    } catch {
      return;
    }
    applyData([], 0);
  }, [applyData]);

  return { notifications, unreadCount, loading, refresh, markOneRead, markAllRead };
}
