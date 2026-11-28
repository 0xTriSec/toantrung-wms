import { api } from '../../services/api';

/**
 * Thông báo nội bộ (chuông realtime) — Giai đoạn 2 (P0.1).
 *
 * Khi Giám đốc từ chối phiếu xuất, BE tạo thông báo cho nhóm
 * Kế toán tổng hợp + Kế toán kho. Hook `useInternalNotifications` poll 10s
 * + refetch khi focus/đổi tab, đồng thời lắng nghe BroadcastChannel để
 * có độ trễ gần như tức thì khi Giám đốc thao tác ở tab khác.
 */
export interface InternalNotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  entity: string | null;
  entityId: string | null;
  reason: string | null;
  actorId: string | null;
  status: 'UNREAD' | 'READ';
  createdAt: string;
}

interface ListResp {
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
  items: InternalNotificationItem[];
}

function normalize(rows: unknown): InternalNotificationItem[] {
  if (!Array.isArray(rows)) return [];
  return (rows as any[])
    .filter((r) => r && typeof r.id === 'string')
    .map((r) => ({
      id: String(r.id),
      type: String(r.type ?? 'OUTBOUND_REJECTED'),
      title: String(r.title ?? ''),
      body: r.body == null ? null : String(r.body),
      entity: r.entity == null ? null : String(r.entity),
      entityId: r.entityId == null ? null : String(r.entityId),
      reason: r.reason == null ? null : String(r.reason),
      actorId: r.actorId == null ? null : String(r.actorId),
      status: r.status === 'READ' ? 'READ' : 'UNREAD',
      createdAt: String(r.createdAt ?? ''),
    }));
}

/** Danh sách thông báo dành cho tôi. BE tự lọc theo id/vai trò. */
export async function fetchInternalNotifications(): Promise<{
  items: InternalNotificationItem[];
  unreadCount: number;
}> {
  const res = await api.get<ListResp>('/internal-notifications', {
    params: { status: 'UNREAD', page: 1, pageSize: 20 },
  });
  const data = res.data as ListResp | undefined;
  return {
    items: normalize(data?.items),
    unreadCount: Number(data?.unreadCount ?? 0),
  };
}

export async function markInternalNotificationRead(id: string): Promise<void> {
  await api.patch(`/internal-notifications/${id}/read`);
}

export async function markAllInternalNotificationsRead(): Promise<void> {
  await api.patch('/internal-notifications/read-all');
}

export function formatNotificationTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
