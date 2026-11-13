export interface ResetNotification {
  id: string;
  username: string;
  requestedAt: string;
}

const SEEN_KEY_PREFIX = 'wms_seen_reset_';

export function seenKey(username?: string | null): string {
  return `${SEEN_KEY_PREFIX}${username ?? 'anonymous'}`;
}

export function loadSeenIds(username?: string | null): string[] {
  try {
    const raw = localStorage.getItem(seenKey(username));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSeenIds(username: string | null | undefined, ids: string[]): void {
  try {
    localStorage.setItem(seenKey(username), JSON.stringify(ids));
  } catch {
    // Bỏ qua lỗi quota / private mode — badge chỉ mất tính bền, không chặn UI.
  }
}

/** Lọc các yêu cầu chưa xem (so theo id). */
export function getUnseen(notifications: ResetNotification[], seenIds: string[]): ResetNotification[] {
  const seen = new Set(seenIds);
  return notifications.filter((n) => !seen.has(n.id));
}

/** Gộp id mới vào danh sách đã xem, giữ tối đa 200 id mới nhất. */
export function mergeSeenIds(prev: string[], next: string[]): string[] {
  const merged = [...prev, ...next.filter((id) => !prev.includes(id))];
  return merged.slice(-200);
}

export function formatRequestTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}
