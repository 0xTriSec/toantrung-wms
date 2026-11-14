import { api } from '../../services/api';

export interface SupplierDashboardQuery {
  startDate: string;
  endDate: string;
}

export interface SupplierActivity {
  id: string;
  code: string;
  kindLabel: string;
  timeLabel: string;
  description: string;
  statusLabel: string;
  statusTone?: 'success' | 'warning' | 'neutral';
}

export interface SupplierDashboardData {
  scopeLabel: string;
  kpis: Array<{ id: string; value: number | null; description?: string }>;
  pendingTasks: Array<{ id: string; title: string; description: string }>;
  activities: SupplierActivity[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Chặn phản hồi Dashboard kho chung, tránh vô tình hiện dữ liệu nội bộ trên FE Nhà cung cấp.
 * Đây chỉ là hàng rào hiển thị bổ sung: phân quyền và lọc theo supplier PHẢI làm ở Backend.
 */
export function isSupplierDashboardResponse(value: unknown): value is SupplierDashboardData {
  if (!isRecord(value)) return false;
  const label = value.scopeLabel;
  const matchesSupplierScope = typeof label === 'string' &&
    (label.startsWith('Nhà cung cấp:') ||
      label === 'Tài khoản chưa liên kết với danh mục nhà cung cấp');
  if (!matchesSupplierScope) return false;
  if (!Array.isArray(value.kpis) || !Array.isArray(value.activities) ||
      !Array.isArray(value.pendingTasks)) return false;
  return (
    value.kpis.every((item: unknown) => isRecord(item) &&
      typeof item.id === 'string' &&
      (item.value === null || typeof item.value === 'number')) &&
    value.activities.every((item: unknown) => isRecord(item) &&
      typeof item.id === 'string' && typeof item.code === 'string' &&
      typeof item.kindLabel === 'string' && typeof item.timeLabel === 'string' &&
      typeof item.description === 'string' && typeof item.statusLabel === 'string') &&
    value.pendingTasks.every((item: unknown) => isRecord(item) &&
      typeof item.id === 'string' && typeof item.title === 'string' &&
      typeof item.description === 'string')
  );
}

/** Không tự gửi role hoặc partnerId: API nhận JWT, Backend chịu trách nhiệm phân quyền. */
export async function getSupplierDashboard(query: SupplierDashboardQuery): Promise<SupplierDashboardData> {
  const { data } = await api.get<unknown>('/dashboard', {
    params: { startDate: query.startDate, endDate: query.endDate },
  });
  if (!isSupplierDashboardResponse(data)) {
    throw new Error('API chưa trả dữ liệu đúng phạm vi Nhà cung cấp. Vui lòng báo Backend Lead kiểm tra.');
  }
  return data;
}
