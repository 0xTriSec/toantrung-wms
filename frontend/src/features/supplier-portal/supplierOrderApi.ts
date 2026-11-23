import { api } from '../../services/api';

export type SupplierPortalStatus = 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED';

export interface SupplierOrderLine {
  materialCode: string;
  materialName?: string;
  unit?: string;
  lotCode?: string;
  unitPrice?: string;
  quantity: string;
}

export interface SupplierOrder {
  id: string;
  receiptNumber?: string;
  receivedDate: string;
  createdAt?: string;
  supplierCode?: string;
  supplierName?: string;
  warehouseCode?: string;
  warehouseName?: string;
  note?: string;
  status: SupplierPortalStatus;
  version: number;
  lines: SupplierOrderLine[];
}

export interface SupplierOrderPage {
  items: SupplierOrder[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SupplierPortalSummary {
  total: number;
  confirmed: number;
  cancelled: number;
  ordered?: number;
  delivering?: number;
  recent: SupplierOrder[];
}

export interface SupplierOrderFilters {
  status?: SupplierPortalStatus;
  from?: string;
  to?: string;
  q?: string;
}

function cleanParams(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = v;
  }
  return out;
}

/**
 * GĐ4 cổng NCC: mọi dữ liệu đi qua /api/v1/supplier-portal (scope theo
 * @CurrentUser().partnerId ở backend, KHÔNG gửi supplierId từ client).
 */
export async function fetchSupplierOrders(
  page = 1,
  pageSize = 20,
  filters: SupplierOrderFilters = {},
): Promise<SupplierOrderPage> {
  const res = await api.get('/supplier-portal/orders', {
    params: cleanParams({ page, pageSize, ...filters }),
  });
  return res.data as SupplierOrderPage;
}

export async function fetchSupplierOrder(id: string): Promise<SupplierOrder> {
  const res = await api.get(`/supplier-portal/orders/${id}`);
  return res.data as SupplierOrder;
}

export async function fetchSupplierSummary(): Promise<SupplierPortalSummary> {
  const res = await api.get('/supplier-portal/summary');
  return res.data as SupplierPortalSummary;
}

/**
 * NCC tự bấm "Xác nhận & giao hàng": ORDERED -> DELIVERING.
 * Kho không bấm hộ; chỉ đổi trạng thái, KHÔNG ghi tồn.
 */
export async function deliverSupplierOrder(id: string, version: number): Promise<SupplierOrder> {
  const res = await api.post(`/supplier-portal/orders/${id}/deliver`, { version });
  return res.data as SupplierOrder;
}

export function supplierOrderStatusCode(error: unknown): number | null {
  if (typeof error === 'object' && error !== null) {
    const status = (error as { response?: { status?: unknown } }).response?.status;
    if (typeof status === 'number') return status;
  }
  return null;
}

export function describeSupplierOrderError(error: unknown): string {
  const status = supplierOrderStatusCode(error);
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403)
    return 'Bạn chưa có quyền xem mục này (403). Tài khoản này không có quyền dữ liệu cổng nhà cung cấp.';
  if (status === 404) return 'Không tìm thấy đơn hàng (404). Đơn có thể thuộc nhà cung cấp khác.';
  if (status === 503)
    return 'Máy chủ tạm quá tải (503). Vui lòng thử lại sau, không hiển thị dữ liệu mẫu.';
  if (typeof error === 'object' && error !== null) {
    const candidate = error as {
      response?: { data?: { message?: unknown } };
      message?: string;
    };
    const message = candidate.response?.data?.message;
    if (typeof message === 'string' && message.trim()) return message;
    if (Array.isArray(message) && message.length) return message.join('; ');
    if (candidate.message && /network|kết nối|timeout/i.test(candidate.message))
      return 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.';
    if (candidate.message) return candidate.message;
  }
  return 'Không tải được đơn hàng của nhà cung cấp.';
}
