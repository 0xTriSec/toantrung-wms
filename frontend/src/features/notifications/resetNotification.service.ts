import { api } from '../../services/api';
import type { ResetNotification } from './notification.types';

interface ResetRowApi {
  id: string;
  username: string;
  requestedAt: string;
}

/** Lấy danh sách yêu cầu quên mật khẩu đang chờ duyệt. Chỉ người có quyền user:manage gọi được. */
export async function fetchPendingResetRequests(): Promise<ResetNotification[]> {
  const res = await api.get<ResetRowApi[]>('/users/password-reset-requests', {
    params: { status: 'PENDING' },
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows
    .filter((r) => r && typeof r.id === 'string' && typeof r.username === 'string')
    .map((r) => ({ id: r.id, username: r.username, requestedAt: r.requestedAt ?? '' }));
}
