import { api } from '../../services/api';

export interface SupplierOrderLine {
  materialCode: string;
  materialName?: string;
  unit?: string;
  lotCode?: string;
  quantity: string;
}

export interface SupplierOrder {
  id: string;
  receiptNumber?: string;
  receivedDate: string;
  warehouseCode?: string;
  warehouseName?: string;
  supplierCode?: string;
  supplierName?: string;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  note?: string;
  lines: SupplierOrderLine[];
}

export interface SupplierOrderPage {
  items: SupplierOrder[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchSupplierOrders(page = 1, pageSize = 20): Promise<SupplierOrderPage> {
  const res = await api.get('/supplier-orders', { params: { page, pageSize } });
  return res.data as SupplierOrderPage;
}

export async function fetchSupplierOrder(id: string): Promise<SupplierOrder> {
  const res = await api.get(`/supplier-orders/${id}`);
  return res.data as SupplierOrder;
}

export function describeSupplierOrderError(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as {
      response?: { data?: { message?: unknown; code?: string } };
      message?: string;
    };
    const payload = candidate.response?.data;
    const message = payload?.message;
    if (typeof message === 'string' && message.trim()) return message;
    if (Array.isArray(message) && message.length) return message.join('; ');
    if (payload?.code) return payload.code;
    if (candidate.message) return candidate.message;
  }
  return 'Không tải được đơn hàng của nhà cung cấp.';
}
