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

function allFailWith(status: number) {
  G.__dStock = async () => { throw { response: { status } }; };
  G.__dJournal = async () => { throw { response: { status } }; };
  G.__dIn = async () => { throw { response: { status } }; };
  G.__dOut = async () => { throw { response: { status } }; };
  G.__dTake = async () => { throw { response: { status } }; };
}

/**
 * GĐ2: quy tắc dữ liệu mẫu được SỬA (quy tắc cũ "401/403/503/mất mạng đều rơi về mẫu" là SAI).
 * - 403 (và 401) -> KHÔNG BAO GIỜ dùng dữ liệu mẫu; phải báo "Bạn chưa có quyền xem mục này".
 * - 503 / mất mạng -> chỉ dùng dữ liệu mẫu khi cờ VITE_DASHBOARD_SAMPLE_FALLBACK=true (mặc định TẮT).
 */
describe('GĐ2 - quy tắc 403 không được rơi về dữ liệu mẫu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    G.__dStock = async () => ({ items: [], asOf: '' });
    G.__dJournal = async () => [];
    G.__dIn = async () => ({ items: [], total: 0 });
    G.__dOut = async () => ({ items: [], total: 0, page: 1, pageSize: 20 });
    G.__dTake = async () => ({ items: [], total: 0 });
    G.__dWh = async () => [];
  });

  it('403 o moi nguon: nem loi "Bạn chưa có quyền xem mục này", KHONG tra du lieu mau', async () => {
    allFailWith(403);
    await expect(getDashboardData(q)).rejects.toThrow(/Bạn chưa có quyền xem mục này/);
  });

  it('401 o moi nguon: cung nem loi, KHONG tra du lieu mau', async () => {
    allFailWith(401);
    await expect(getDashboardData(q)).rejects.toThrow(/Bạn chưa có quyền xem mục này/);
  });

  it('503 o moi nguon va co du lieu mau biet: nem loi 503, KHONG tra du lieu mau mac dinh', async () => {
    allFailWith(503);
    await expect(getDashboardData(q)).rejects.toThrow(/503/);
  });

  it('mat mang (khong co ma HTTP): nem loi ket noi, KHONG tra du lieu mau mac dinh', async () => {
    G.__dStock = async () => { throw new Error('Network Error'); };
    G.__dJournal = async () => { throw new Error('Network Error'); };
    G.__dIn = async () => { throw new Error('Network Error'); };
    G.__dOut = async () => { throw new Error('Network Error'); };
    G.__dTake = async () => { throw new Error('Network Error'); };
    await expect(getDashboardData(q)).rejects.toThrow(/kết nối/i);
  });
});
