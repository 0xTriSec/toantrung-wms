import { api } from '../../services/api';

export interface OutboundApiLine {
  id: string;
  materialCode: string;
  batchId: string | null;
  quantity: string;
}

export interface OutboundApiVoucher {
  id: string;
  issueNumber: string | null;
  issueDate: string | null;
  createdAt: string;
  warehouseId: string;
  recipientId: string | null;
  projectId: string | null;
  status: string;
  createdById: string;
  approvedById: string | null;
  approvedAt: string | null;
  lines: OutboundApiLine[];
}

export interface OutboundApiVoucherPage {
  items: OutboundApiVoucher[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchOutboundVouchers(page = 1, pageSize = 100): Promise<OutboundApiVoucherPage> {
  const response = await api.get('/outbound-vouchers', { params: { page, pageSize } });
  return response.data as OutboundApiVoucherPage;
}
