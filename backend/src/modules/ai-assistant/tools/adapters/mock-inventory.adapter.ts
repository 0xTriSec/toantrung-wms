import type {
  AiInventoryPort,
  AuditSearchResult,
  IssuedByProjectParams,
  IssuedByProjectResult,
  LowStockAlertParams,
  LowStockAlertResult,
  PeriodSummaryParams,
  PeriodSummaryResult,
  RecentTransactionsResult,
  ReusableRecoveredResult,
  StockBalanceResult,
  StockCardParams,
  StockCardResult,
  StocktakeDiffResult,
} from '../data-ports';

/** Adapter gia khi backend kho chua san sang: tra rong de orchestrator bao no_evidence. */
export class MockInventoryAdapter implements AiInventoryPort {
  async getStockBalance(): Promise<StockBalanceResult | null> {
    return null;
  }
  async getStockCard(p: StockCardParams): Promise<StockCardResult> {
    return {
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER', orderStatus: 'DISPLAY_ONLY',
      materialCode: p.materialCode, opening: '0', inbound: '0', outbound: '0', closing: '0',
      asOf: new Date().toISOString(), from: p.from ?? null, to: p.to ?? '', rows: [],
    };
  }
  async getIssuedByProject(p: IssuedByProjectParams): Promise<IssuedByProjectResult> {
    return { projectCode: p.projectCode, total: 0, items: [], asOf: new Date().toISOString() };
  }
  async listRecentTransactions(): Promise<RecentTransactionsResult> {
    return { total: 0, asOf: new Date().toISOString(), items: [] };
  }
  async listStocktakeDifferences(): Promise<StocktakeDiffResult> {
    return { total: 0, items: [] };
  }
  async getPeriodSummary(p: PeriodSummaryParams): Promise<PeriodSummaryResult> {
    return { from: p.from ?? null, to: p.to ?? '', asOf: new Date().toISOString(), groups: [] };
  }
  async getLowStockAlerts(p: LowStockAlertParams): Promise<LowStockAlertResult> {
    return { from: p.from ?? null, to: p.to ?? '', asOf: new Date().toISOString(), monthsObserved: '8.77', items: [] };
  }
  async listReusableRecovered(): Promise<ReusableRecoveredResult> {
    return { total: 0, asOf: new Date().toISOString(), items: [] };
  }
  async searchAudit(): Promise<AuditSearchResult> {
    return { total: 0, asOf: new Date().toISOString(), items: [] };
  }
}
