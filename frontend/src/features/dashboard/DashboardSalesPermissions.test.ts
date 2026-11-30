import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDashboardData } from '../../services/dashboardservice';

vi.mock('../stock-report/stockReportApi', () => ({
  fetchStockReports: (...a: unknown[]) => (globalThis as any).__dStock(...a),
  fetchWarehouses: (...a: unknown[]) => (globalThis as any).__dWh(...a),
}));
vi.mock('../inventory/journalApi', () => ({
  fetchInventoryJournal: (...a: unknown[]) => (globalThis as any).__dJournal(...a),
}));
vi.mock('../inbound-voucher/inboundVoucherApi', () => ({
  fetchInboundVouchers: (...a: unknown[]) => (globalThis as any).__dIn(...a),
}));
vi.mock('../outbound-voucher/outboundVoucherApi', () => ({
  fetchOutboundVouchersPage: (...a: unknown[]) => (globalThis as any).__dOut(...a),
}));
vi.mock('../stocktake/stocktakeApi', () => ({
  fetchStocktakes: (...a: unknown[]) => (globalThis as any).__dTake(...a),
}));

const G = globalThis as any;
const q = { startDate: '2026-11-01', endDate: '2026-11-30' };
const SALES = ['outbound:view', 'catalog:view', 'journal:view', 'stock:view'];
const ACCOUNTANT = ['stocktake:manage', 'journal:view', 'stock:view'];

/**
 * BA 2026-11-30: KINH DOANH có 4 quyền CHỈ ĐỌC, không có stocktake:manage.
 * Dashboard phải bỏ qua nguồn kiểm kê thay vì gọi API 403 rồi hiện banner đỏ.
 * Không tự cấp thêm quyền cho SALES.
 */
describe('Dashboard theo quyền — BA 2026-11-30', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__dStock = vi.fn(async () => ({ items: [], asOf: '' }));
    G.__dJournal = vi.fn(async () => []);
    G.__dIn = vi.fn(async () => ({ items: [], total: 0 }));
    G.__dOut = vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20 }));
    G.__dTake = vi.fn(async () => { throw new Error('SALES must not call /stocktakes'); });
    G.__dWh = vi.fn(async () => []);
  });

  it('SALES: khong goi /stocktakes, khong co loi kiem ke', async () => {
    const data = await getDashboardData({ ...q, permissions: SALES });
    expect(G.__dTake).not.toHaveBeenCalled();
    expect(data.errors?.stocktake).toBeUndefined();
    expect(G.__dStock).toHaveBeenCalled();
    expect(G.__dJournal).toHaveBeenCalled();
    expect(G.__dIn).toHaveBeenCalled();
    expect(G.__dOut).toHaveBeenCalled();
  });

  it('KE TOAN: van goi /stocktakes nhu cu', async () => {
    G.__dTake = vi.fn(async () => ({ items: [], total: 0 }));
    await getDashboardData({ ...q, permissions: ACCOUNTANT });
    expect(G.__dTake).toHaveBeenCalledTimes(1);
  });

  it('khong truyen permissions (caller cu): giu hanh vi cu, van goi /stocktakes', async () => {
    G.__dTake = vi.fn(async () => ({ items: [], total: 0 }));
    await getDashboardData(q);
    expect(G.__dTake).toHaveBeenCalledTimes(1);
  });
});
