import { api } from '../../services/api';

export interface SupplierDashboardQuery {
  startDate: string;
  endDate: string;
}

/**
 * Những trường Backend cần bổ sung để đáp ứng FR20: số lượng, mã lô,
 * đơn giá, thành tiền của từng dòng đơn nhập mua.
 */
export interface SupplierOrderLine {
  id?: string;
  materialCode?: string;
  materialName?: string;
  lotCode?: string;
  quantity?: number | null;
  unitPrice?: number | null;
  amount?: number | null;
}

export interface SupplierActivity {
  id: string;
  code: string;
  kindLabel: string;
  timeLabel: string;
  description: string;
  statusLabel: string;
  statusTone?: 'success' | 'warning' | 'neutral';
  lines?: SupplierOrderLine[];
}

// Giữ nguyên contract hiện tại: tránh làm hỏng API /dashboard đang sử dụng.
export interface SupplierDashboardData {
  scopeLabel: string;
  kpis: Array<{ id: string; value: number | null; description?: string }>;
  pendingTasks: Array<{ id: string; title: string; description: string }>;
  activities: SupplierActivity[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function optionalNumber(value: unknown): boolean {
  return value === undefined || value === null ||
    (typeof value === 'number' && Number.isFinite(value));
}

function optionalStatusTone(value: unknown): boolean {
  return value === undefined || value === 'success' ||
    value === 'warning' || value === 'neutral';
}

function isSupplierOrderLine(value: unknown): value is SupplierOrderLine {
  if (!isRecord(value)) return false;
  return optionalText(value.id) && optionalText(value.materialCode) &&
    optionalText(value.materialName) && optionalText(value.lotCode) &&
    optionalNumber(value.quantity) && optionalNumber(value.unitPrice) &&
    optionalNumber(value.amount);
}

/**
 * FE chặn sai cấu trúc dữ liệu; Backend vẫn PHẢI xác thực JWT,
 * phân quyền supplier-order:view-own và chỉ truy vấn đơn thuộc đúng nhà cung cấp.
 */
export function isSupplierDashboardResponse(value: unknown): value is SupplierDashboardData {
  if (!isRecord(value)) return false;

  const label = value.scopeLabel;
  const supplierScope = typeof label === 'string' &&
    (label.startsWith('Nhà cung cấp:') ||
      label === 'Tài khoản chưa liên kết với danh mục nhà cung cấp');

  if (!supplierScope || !Array.isArray(value.kpis) ||
      !Array.isArray(value.pendingTasks) || !Array.isArray(value.activities)) {
    return false;
  }

  return value.kpis.every((kpi: unknown) =>
    isRecord(kpi) && typeof kpi.id === 'string' &&
    (kpi.value === null || (typeof kpi.value === 'number' && Number.isFinite(kpi.value)))
  ) && value.pendingTasks.every((task: unknown) =>
    isRecord(task) && typeof task.id === 'string' &&
    typeof task.title === 'string' && typeof task.description === 'string'
  ) && value.activities.every((activity: unknown) =>
    isRecord(activity) && typeof activity.id === 'string' &&
    typeof activity.code === 'string' && typeof activity.kindLabel === 'string' &&
    typeof activity.timeLabel === 'string' && typeof activity.description === 'string' &&
    typeof activity.statusLabel === 'string' &&
    optionalStatusTone(activity.statusTone) &&
    (activity.lines === undefined ||
      (Array.isArray(activity.lines) && activity.lines.every(isSupplierOrderLine)))
  );
}

/** Không gửi partnerId/role: Backend lấy danh tính nhà cung cấp từ token. */
export async function getSupplierDashboard(query: SupplierDashboardQuery): Promise<SupplierDashboardData> {
  const { data } = await api.get<unknown>('/dashboard', {
    params: { startDate: query.startDate, endDate: query.endDate },
  });

  if (!isSupplierDashboardResponse(data)) {
    throw new Error('API chưa trả về dữ liệu đúng phạm vi nhà cung cấp. Vui lòng liên hệ Backend Lead.');
  }

  return data;
}
