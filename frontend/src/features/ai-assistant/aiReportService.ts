import { api } from '../../services/api';

export interface ReportSummaryItem {
  materialCode: string;
  materialName: string;
  warehouseCode: string;
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
}

export interface InventorySummaryResponse {
  period: { from: string; to: string };
  asOf: string;
  total: number;
  page: number;
  pageSize: number;
  negativeCount: number;
  highlights: string[];
  narrative: string;
  aiEnabled: boolean;
  items: ReportSummaryItem[];
  updatedAt: string;
}

export interface RestockItem {
  materialCode: string;
  materialName: string;
  warehouseCode: string;
  unit: string;
  closing: string;
  avgOutboundPerMonth: string;
  groupCode: string;
  safetyMonths: string;
  threshold: string;
  shortage: string;
  status: string;
  actualCountDate: string | null;
  /**
   * H3 (BA 2026-12-06, câu 40): nguồn của ngưỡng đã dùng.
   * - `WAREHOUSE` : ngưỡng riêng của đúng kho này (bảng `warehouse_thresholds`).
   * - `MATERIAL`  : ngưỡng chung theo mã (bảng `material_thresholds` của GĐ4).
   * - `COMPUTED`  : không có ngưỡng trong DB -> dùng công thức BA A–H.
   */
  thresholdSource?: 'WAREHOUSE' | 'MATERIAL' | 'COMPUTED';
}

export interface RestockResponse {
  window: { from: string; to: string; monthsObserved: string };
  asOf: string;
  total: number;
  page: number;
  pageSize: number;
  kpi: {
    total: number;
    outOfStock: number;
    below: number;
    soon: number;
    safe: number;
    watch: number;
    recovered: number;
  };
  highlights: string[];
  narrative: string;
  aiEnabled: boolean;
  items: RestockItem[];
  updatedAt: string;
}

export interface ReuseItem {
  materialCode: string;
  materialName: string;
  warehouseCode: string;
  quantity: string;
  condition: string;
  note: string;
  baseCode: string | null;
  canCompensate: boolean | null;
  qcBadge: string;
}

export interface ReuseResponse {
  total: number;
  page: number;
  pageSize: number;
  asOf: string;
  items: ReuseItem[];
  note: string;
  updatedAt: string;
}

export interface ActivityItem {
  id: string;
  createdAt: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  actorId: string | null;
  actorUsername: string | null;
  actorName: string | null;
}

export interface ActivityResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ActivityItem[];
  updatedAt: string;
}

export interface ThresholdConfigResponse {
  observation: { from: string; to: string; days: number; monthsObserved: number };
  daysPerMonth: number;
  nearFactor: number;
  floor: number;
  note: string;
  overrides: Array<Record<string, unknown>>;
  updatedAt: string;
}

function qs(params: Record<string, string | number | undefined>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') s.set(k, String(v));
  }
  const str = s.toString();
  return str ? `?${str}` : '';
}

export async function fetchInventorySummary(params: {
  from?: string; to?: string; warehouseCode?: string; materialCode?: string; page?: number; pageSize?: number;
}): Promise<InventorySummaryResponse> {
  const res = await api.get(`/ai-report/inventory-summary${qs(params as Record<string, string | number | undefined>)}`);
  return res.data as InventorySummaryResponse;
}

export async function fetchRestock(params: {
  warehouseCode?: string; materialCode?: string; status?: string; q?: string; page?: number; pageSize?: number;
}): Promise<RestockResponse> {
  const res = await api.get(`/ai-report/restock-suggestions${qs(params as Record<string, string | number | undefined>)}`);
  return res.data as RestockResponse;
}

export async function fetchReuse(params: {
  warehouseCode?: string; materialCode?: string; q?: string; page?: number; pageSize?: number;
}): Promise<ReuseResponse> {
  const res = await api.get(`/ai-report/reuse-suggestions${qs(params as Record<string, string | number | undefined>)}`);
  return res.data as ReuseResponse;
}

export async function fetchActivity(params: {
  action?: string; entity?: string; actorId?: string; q?: string; from?: string; to?: string; page?: number; pageSize?: number;
}): Promise<ActivityResponse> {
  const res = await api.get(`/ai-report/activity-log${qs(params as Record<string, string | number | undefined>)}`);
  return res.data as ActivityResponse;
}

export async function fetchThresholdConfig(): Promise<ThresholdConfigResponse> {
  const res = await api.get('/ai-report/threshold-config');
  return res.data as ThresholdConfigResponse;
}

export async function upsertThreshold(materialCode: string, manualThreshold: number | null): Promise<unknown> {
  const res = await api.put('/ai-report/threshold-config', { materialCode, manualThreshold });
  return res.data;
}
