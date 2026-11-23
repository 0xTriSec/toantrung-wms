import { api } from '../../services/api';

export interface InboundApiLine {
  materialId: string;
  materialName?: string;
  unit?: string;
  lotId?: string;
  lotCode?: string;
  unitPrice?: string;
  quantity: string;
}

export interface InboundVoucher {
  id: string;
  receiptNumber?: string;
  warehouseCode?: string;
  warehouseName?: string;
  supplierCode?: string;
  supplierName?: string;
  warehouseId: string;
  receivedDate: string;
  supplierId: string;
  projectId?: string;
  note?: string;
  lines: InboundApiLine[];
  status: 'DRAFT' | 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED';
  version: number;
  createdBy: string;
  createdByName?: string;
  createdAt?: string;
  confirmedBy?: string;
  confirmedByName?: string;
  confirmedAt?: string;
  cancelReason?: string;
}

export interface InboundVoucherList {
  items: InboundVoucher[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateInboundPayload {
  receiptNumber?: string;
  warehouseId: string;
  receivedDate: string;
  supplierId: string;
  projectId?: string;
  note?: string;
  lines: InboundApiLine[];
}

export async function fetchInboundVouchers(page = 1, pageSize = 20): Promise<InboundVoucherList> {
  const res = await api.get('/inbound-vouchers', { params: { page, pageSize } });
  return res.data as InboundVoucherList;
}

export async function fetchInboundVoucher(id: string): Promise<InboundVoucher> {
  const res = await api.get(`/inbound-vouchers/${id}`);
  return res.data as InboundVoucher;
}

export async function createInboundVoucher(payload: CreateInboundPayload): Promise<InboundVoucher> {
  const res = await api.post('/inbound-vouchers', payload);
  return res.data as InboundVoucher;
}

export async function updateInboundVoucher(
  id: string,
  payload: CreateInboundPayload & { version: number },
): Promise<InboundVoucher> {
  const res = await api.put(`/inbound-vouchers/${id}`, payload);
  return res.data as InboundVoucher;
}

export async function confirmInboundVoucher(id: string, version: number): Promise<InboundVoucher> {
  const res = await api.post(`/inbound-vouchers/${id}/confirm`, { version });
  return res.data as InboundVoucher;
}

/**
 * Chuyển trạng thái vòng đời (NCC nhận đơn / NCC giao hàng).
 * KHÔNG ghi tồn; chuyển sang CONFIRMED dùng confirmInboundVoucher.
 */
export async function transitionInboundVoucher(
  id: string,
  version: number,
  status: 'DRAFT' | 'ORDERED' | 'DELIVERING',
): Promise<InboundVoucher> {
  const res = await api.post(`/inbound-vouchers/${id}/transition`, { version, status });
  return res.data as InboundVoucher;
}

export async function cancelInboundVoucher(id: string, version: number, cancelReason: string): Promise<InboundVoucher> {
  const res = await api.post(`/inbound-vouchers/${id}/cancel`, { version, cancelReason });
  return res.data as InboundVoucher;
}
