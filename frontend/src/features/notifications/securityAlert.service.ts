import { api } from '../../services/api';

export interface SecurityAlertItem {
  id: string;
  type: string;
  ip: string;
  ipKind: 'UNKNOWN' | 'LOOPBACK' | 'DOCKER_GATEWAY' | 'PRIVATE_LAN' | 'PUBLIC' | string | null;
  failureCount: number;
  windowMinutes: number;
  firstSeenAt: string;
  lastSeenAt: string;
  usernames: string[];
  status: 'UNREAD' | 'READ';
  createdAt: string;
}

interface ListResp {
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
  items: SecurityAlertItem[];
}

function normalize(rows: unknown): SecurityAlertItem[] {
  if (!Array.isArray(rows)) return [];
  return (rows as any[])
    .filter((r) => r && typeof r.id === 'string')
    .map((r) => ({
      id: String(r.id),
      type: String(r.type ?? 'LOGIN_FAILURE_BURST'),
      ip: String(r.ip ?? ''),
      ipKind: (r.ipKind ?? null) as SecurityAlertItem['ipKind'],
      failureCount: Number(r.failureCount ?? 0),
      windowMinutes: Number(r.windowMinutes ?? 15),
      firstSeenAt: String(r.firstSeenAt ?? r.createdAt ?? ''),
      lastSeenAt: String(r.lastSeenAt ?? r.createdAt ?? ''),
      usernames: Array.isArray(r.usernames) ? r.usernames.filter((u: unknown) => typeof u === 'string') : [],
      status: r.status === 'READ' ? 'READ' : 'UNREAD',
      createdAt: String(r.createdAt ?? ''),
    }));
}

/** Danh sách cảnh báo UNREAD. Chỉ người có quyền user:manage gọi được (BE trả 403 nếu không). */
export async function fetchUnreadSecurityAlerts(): Promise<{ items: SecurityAlertItem[]; unreadCount: number }> {
  const res = await api.get<ListResp>('/security-alerts', { params: { status: 'UNREAD', page: 1, pageSize: 20 } });
  const data = res.data as ListResp | undefined;
  return { items: normalize(data?.items), unreadCount: Number(data?.unreadCount ?? 0) };
}

export async function markSecurityAlertRead(id: string): Promise<void> {
  await api.patch(`/security-alerts/${id}/read`);
}

export async function markAllSecurityAlertsRead(): Promise<void> {
  await api.patch('/security-alerts/read-all');
}

export function formatAlertTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}

export function ipKindLabel(kind: SecurityAlertItem['ipKind']): string | null {
  if (kind === 'DOCKER_GATEWAY') return 'Gateway Docker (IP thật bị NAT che)';
  if (kind === 'LOOPBACK') return 'Máy chủ (truy cập trực tiếp)';
  if (kind === 'PRIVATE_LAN') return 'Mạng nội bộ';
  if (kind === 'PUBLIC') return null;
  return null;
}
