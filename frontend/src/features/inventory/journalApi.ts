import { api } from '../../services/api';

export interface JournalMovement {
  id: string;
  documentDate: string;
  sequence: string;
  documentNumber: string;
  operationType: string;
  direction: 'IN' | 'OUT';
  quantity: string;
  materialCode: string;
  materialName: string;
  unit: string;
  lotCode: string | null;
  lotId?: string | null;
  warehouseCode: string;
  projectCode: string | null;
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  partnerCode: string | null;
  spctCode: string | null;
  description: string | null;
  status: string;
  sourceType?: string;
  sourceId?: string;
  performedById?: string;
  /** Trạng thái vòng đời của phiếu gốc (nguồn sự thật cho cột "Trạng thái"). */
  sourceStatus?: string | null;
  /** Người xác nhận phiếu nhập gốc (phân biệt "Đã ghi nhận" vs "Hoàn thành"). */
  sourceConfirmedBy?: string | null;
}

export interface JournalQuery {
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
  lotCode?: string;
  projectCode?: string;
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  operationType?: string;
  direction?: 'IN' | 'OUT';
  page?: number;
  pageSize?: number;
  q?: string;
}

export interface JournalResponse {
  items: JournalMovement[];
  total: number;
  page: number;
  pageSize: number;
  from: string | null;
  to: string;
  asOf: string;
}

export async function fetchInventoryJournal(query: JournalQuery): Promise<JournalResponse> {
  const params: Record<string, string | number> = {};
  if (query.from) params.from = query.from;
  if (query.to) params.to = query.to;
  if (query.warehouseCode) params.warehouseCode = query.warehouseCode;
  if (query.materialCode) params.materialCode = query.materialCode;
  if (query.lotCode) params.lotCode = query.lotCode;
  if (query.projectCode) params.projectCode = query.projectCode;
  if (query.stockType) params.stockType = query.stockType;
  if (query.operationType) params.operationType = query.operationType;
  if (query.direction) params.direction = query.direction;
  if (query.q?.trim()) params.q = query.q.trim();
  params.page = query.page ?? 1;
  params.pageSize = query.pageSize ?? 20;
  const res = await api.get('/inventory-journals', { params });
  return res.data as JournalResponse;
}
