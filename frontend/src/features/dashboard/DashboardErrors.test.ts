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
const stockRow = { materialCode: 'N_A35', materialName: 'Bo', unit: 'Cai', warehouseCode: 'KCTY', lotCode: null, lotId: null, stockType: 'MATERIAL', opening: '10', inbound: '5', outbound: '3', closing: '12' };

function allOk() {
  G.__dStock = async () => ({ items: [stockRow], asOf: '' });
  G.__dJournal = async () => [{ id: '1', documentDate: '2026-11-10', documentNumber: 'PNK1', operationType: 'PURCHASE_RECEIPT', direction: 'IN', quantity: '5', materialCode: 'N_A35', materialName: 'Bo', unit: 'Cai', lotCode: null, warehouseCode: 'KCTY', projectCode: null, stockType: 'MATERIAL', partnerCode: null, spctCode: null, description: '', status: 'POSTED' }];
  G.__dIn = async () => ({ items: [], total: 0 });
  G.__dOut = async () => ({ items: [], total: 0, page: 1, pageSize: 20 });
  G.__dTake = async () => ({ items: [], total: 0 });
  G.__dWh = async () => [{ id: 'w', warehouseCode: 'KCTY', warehouseName: 'Kho CT', warehouseType: 'NORMAL' }];
}

describe('Dashboard 8 kich ban loi tung nguon (BUG-R8-01)', () => {
  beforeEach(() => { vi.clearAllMocks(); allOk(); });
  it('1. tat ca thanh cong: khong mock, co so that', async () => {
    const d = await getDashboardData(q);
    expect(d.isMock).toBe(false);
    expect(d.stats.materialCount).toBe(1);
  });
  it.each([
    ['stock', '__dStock'],
    ['journal', '__dJournal'],
    ['inbound', '__dIn'],
    ['outbound', '__dOut'],
    ['stocktake', '__dTake'],
    ['warehouses', '__dWh'],
  ])('2-7. mot nguon %s loi: the do phai co trang thai loi rieng, khong hien 0 gia', async (_name, key) => {
    G[key] = async () => { throw { response: { status: 500 } }; };
    const d = await getDashboardData(q);
    // Ky vong BA: phai biet the nao loi thay vi hien 0 gia.
    // Hien tai service chi tra stats so + isMock=false -> test DO de ghi loi san pham.
    const errors = (d as unknown as { errors?: Record<string, unknown> }).errors;
    expect(errors, `nguon ${_name} loi nhung khong co co trang thai loi rieng`).toBeDefined();
  });
  it('8. tat ca nguon loi 503 + co bat mau: isMock true + bieu ngu mau; mac dinh TAT thi nem loi', async () => {
    G.__dStock = async () => { throw { response: { status: 503 } }; };
    G.__dJournal = async () => { throw { response: { status: 503 } }; };
    G.__dIn = async () => { throw { response: { status: 503 } }; };
    G.__dOut = async () => { throw { response: { status: 503 } }; };
    G.__dTake = async () => { throw { response: { status: 503 } }; };
    // GĐ2 (quy tắc ĐÃ SỬA): mặc định cờ TẮT -> ném lỗi 503, KHÔNG trả mẫu.
    await expect(getDashboardData(q)).rejects.toThrow(/503/);
    // Khi bật cờ VITE_DASHBOARD_SAMPLE_FALLBACK=true -> mới được trả mẫu kèm biểu ngữ.
    (globalThis as any).__DASHBOARD_SAMPLE_FALLBACK__ = 'true';
    try {
      const d = await getDashboardData(q);
      expect(d.isMock).toBe(true);
    } finally {
      delete (globalThis as any).__DASHBOARD_SAMPLE_FALLBACK__;
    }
  });
});
