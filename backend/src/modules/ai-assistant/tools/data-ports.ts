/** Port doc du lieu kho GĐ2 (AI-03 muc 3). Chi doc, khong sua du lieu. */

import type { StockSourceMode } from './threshold-rules';

export const AI_INVENTORY_PORT = Symbol('AI_INVENTORY_PORT');

export interface StockBalanceParams {
  materialCode: string;
  warehouseCode?: string;
  lotCode?: string;
  asOf?: string;
}

export interface StockBalanceResult {
  materialCode: string;
  materialName: string;
  unit: string;
  warehouseCode: string | null;
  lotCode: string | null;
  closing: string;
  asOf: string;
}

export interface StockCardParams {
  materialCode: string;
  from?: string;
  to?: string;
  warehouseCode?: string;
  lotCode?: string;
  page?: number;
  pageSize?: number;
}

export interface StockCardResult {
  runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER';
  orderStatus: 'DISPLAY_ONLY';
  materialCode: string;
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
  asOf: string;
  from: string | null;
  to: string;
  rows: Array<{
    documentDate: string;
    documentNumber: string;
    operationType: string;
    direction: string;
    quantity: string;
    balance: null;
    warehouseCode: string;
  }>;
}

export interface IssuedByProjectParams {
  projectCode: string;
  materialCode?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface IssuedByProjectResult {
  projectCode: string;
  total: number;
  items: Array<{
    documentDate: string;
    documentNumber: string;
    materialCode: string;
    materialName: string;
    quantity: string;
    warehouseCode: string;
  }>;
  asOf: string;
}

export interface RecentTransactionsParams {
  materialCode?: string;
  warehouseCode?: string;
  projectCode?: string;
  limit?: number;
}

export interface RecentTransactionsResult {
  total: number;
  asOf: string;
  items: Array<{
    documentDate: string;
    documentNumber: string;
    operationType: string;
    direction: string;
    materialCode: string;
    materialName: string;
    quantity: string;
    warehouseCode: string;
    projectCode: string | null;
  }>;
}

export interface StocktakeDiffParams {
  warehouseCode?: string;
  materialCode?: string;
  limit?: number;
}

export interface StocktakeDiffResult {
  total: number;
  items: Array<{
    stockTakeNumber: string;
    warehouseCode: string;
    materialCode: string;
    systemQuantity: string;
    actualQuantity: string;
    discrepancyQuantity: string;
    status: string;
  }>;
}

export interface PeriodSummaryParams {
  groupOriginal?: boolean;
  lotCode?: string;
  projectCode?: string;
  materialGroup?: string;
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
}

export interface PeriodSummaryResult {
  from: string | null;
  to: string;
  asOf: string;
  groups: Array<{
    lotCode?: string | null;
    lotId?: string | null;
    stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
    materialGroup?: string | null;
    unit?: string;
    materialCode: string;
    materialName: string;
    warehouseCode: string;
    opening: string;
    inbound: string;
    outbound: string;
    closing: string;
  }>;
}

export interface LowStockAlertParams {
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
  /**
   * Nguon ton thuc te dung cho canh bao.
   * - 'LEDGER' (mac dinh): ton cuoi so.
   * - 'APPROVED_COUNT': thuc kiem da duyet gan nhat (neu co).
   */
  actualStockSource?: StockSourceMode;
}

export interface LowStockAlertItem {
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
  /** Ngay thuc kiem gan nhat (ISO) khi dung nguon thuc kiem; null khi dung ton so. */
  actualCountDate?: string | null;
}

export interface LowStockAlertResult {
  from: string | null;
  to: string;
  asOf: string;
  monthsObserved: string;
  items: LowStockAlertItem[];
}

export interface ReusableRecoveredParams {
  warehouseCode?: string;
  materialCode?: string;
  limit?: number;
}

export interface ReusableRecoveredResult {
  total: number;
  asOf: string;
  items: Array<{
    materialCode: string;
    materialName: string;
    warehouseCode: string;
    quantity: string;
    condition: string;
    note: string;
    lotId?: string | null;
    lotCode?: string | null;
    projectCode?: string | null;
  }>;
}

export interface AuditSearchParams {
  action?: string;
  entity?: string;
  entityId?: string;
  limit?: number;
}

export interface AuditSearchResult {
  total: number;
  asOf: string;
  items: Array<{
    id: string;
    actorId: string | null;
    action: string;
    entity: string | null;
    entityId: string | null;
    createdAt: string;
  }>;
}

export interface AiInventoryPort {
  getStockBalance(params: StockBalanceParams): Promise<StockBalanceResult | null>;
  getStockCard(params: StockCardParams): Promise<StockCardResult>;
  getIssuedByProject(params: IssuedByProjectParams): Promise<IssuedByProjectResult>;
  listRecentTransactions(params: RecentTransactionsParams): Promise<RecentTransactionsResult>;
  listStocktakeDifferences(params: StocktakeDiffParams): Promise<StocktakeDiffResult>;
  getPeriodSummary(params: PeriodSummaryParams): Promise<PeriodSummaryResult>;
  getLowStockAlerts(params: LowStockAlertParams): Promise<LowStockAlertResult>;
  listReusableRecovered(params: ReusableRecoveredParams): Promise<ReusableRecoveredResult>;
  searchAudit(params: AuditSearchParams): Promise<AuditSearchResult>;
}
