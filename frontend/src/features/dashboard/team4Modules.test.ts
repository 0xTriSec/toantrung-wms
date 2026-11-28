import { describe, expect, it, vi, beforeEach } from 'vitest';
import { getDashboardData } from '../../services/dashboardservice';
import { getAuditLogData } from '../audit-log/auditLogservice';
import { getStocktakeAccess } from '../stocktake/Stocktake';
import { ROUTES } from '../../routes/paths';
import { api } from '../../services/api';

// Test này trước đây gọi API thật (không mock) nên phụ thuộc phiên đăng nhập
// của máy dev: không có token hợp lệ -> BE trả 401/403 -> getDashboardData ném
// lỗi "Bạn chưa có quyền xem mục này (403)" và test FAIL. Đây là lỗi môi
// trường, không phải lỗi logic. Mock API để test chạy độc lập & xanh ổn định.
vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  setAccessToken: vi.fn(),
}));

const mockGet = api.get as unknown as ReturnType<typeof vi.fn>;

const stockReportRows = [
  {
    materialCode: 'VT001',
    materialName: 'Vật tư 1',
    unit: 'Cái',
    warehouseCode: 'KHO01',
    lotCode: null,
    lotId: null,
    stockType: 'MATERIAL' as const,
    opening: '100',
    inbound: '50',
    outbound: '30',
    closing: '120',
  },
  {
    materialCode: 'VT002',
    materialName: 'Vật tư 2',
    unit: 'Cái',
    warehouseCode: 'THUHOI',
    lotCode: null,
    lotId: null,
    stockType: 'RECOVERED' as const,
    opening: '0',
    inbound: '10',
    outbound: '0',
    closing: '10',
  },
];

function mockDashboardApis() {
  mockGet.mockImplementation((url: string) => {
    if (url === '/stock-reports') {
      return Promise.resolve({
        data: { items: stockReportRows, total: stockReportRows.length, page: 1, pageSize: 100 },
      });
    }
    if (url === '/warehouses/all') {
      return Promise.resolve({
        data: {
          items: [
            { id: 'w1', warehouseCode: 'KHO01', warehouseName: 'Kho 1', warehouseType: 'MAIN' },
            { id: 'w2', warehouseCode: 'KHO02', warehouseName: 'Kho 2', warehouseType: 'MAIN' },
          ],
        },
      });
    }
    if (url === '/inventory-journals') {
      return Promise.resolve({
        data: {
          items: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              documentDate: '2026-09-10',
              sequence: '1',
              documentNumber: 'PNK001',
              operationType: 'NHAP',
              direction: 'IN' as const,
              quantity: '5',
              materialCode: 'VT001',
              materialName: 'Vật tư 1',
              unit: 'Cái',
              lotCode: null,
              warehouseCode: 'KHO01',
              projectCode: null,
              stockType: 'MATERIAL' as const,
              partnerCode: null,
              spctCode: null,
              description: null,
              status: 'RECORDED',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 100,
          from: '2026-09-01',
          to: '2026-09-30',
          asOf: '2026-09-30',
        },
      });
    }
    if (url === '/inbound-vouchers') {
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 20 } });
    }
    if (url === '/outbound-vouchers') {
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 100 } });
    }
    if (url === '/stocktakes') {
      return Promise.resolve({ data: { items: [], total: 0, page: 1, pageSize: 20 } });
    }
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}

describe('team 4 frontend modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDashboardApis();
  });

  it('supports dashboard success, empty and error states', async () => {
    const query = { startDate: '2026-09-01', endDate: '2026-09-30' };
    const success = await getDashboardData(query);
    const empty = await getDashboardData({ ...query, mode: 'empty' });

    expect(success.stats.warehouseCount).toBeGreaterThan(0);
    expect(success.stats.materialCount).toBeGreaterThan(0);
    expect(success.chart.length).toBeGreaterThan(0);
    expect(empty.chart).toEqual([]);
    await expect(getDashboardData({ ...query, mode: 'error' })).rejects.toThrow();
  });

  it('dashboard báo lỗi quyền khi toàn bộ nguồn dữ liệu trả 403', async () => {
    mockGet.mockRejectedValue({ response: { status: 403, data: { message: 'Không đủ quyền' } } });
    await expect(
      getDashboardData({ startDate: '2026-09-01', endDate: '2026-09-30' }),
    ).rejects.toThrow(/403/);
  });

  it('supports audit-log success, empty and error states', async () => {
    expect((await getAuditLogData()).logs.length).toBeGreaterThan(0);
    expect((await getAuditLogData('empty')).logs).toEqual([]);
    await expect(getAuditLogData('error')).rejects.toThrow();
  });

  it('derives stocktake actions from real permission codes', () => {
    const warehouse = getStocktakeAccess(['stocktake:manage']);
    const general = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    const denied = getStocktakeAccess([]);

    expect(warehouse).toMatchObject({ canView: true, canCount: true, canAdjust: false });
    expect(general.canAdjust).toBe(true);
    expect(denied.canView).toBe(false);
  });

  it('exposes stocktake and settings routes through shared paths', () => {
    expect(ROUTES.stocktakeAsia).toBe('/stocktake/asia');
    expect(ROUTES.stocktakeDiscrepancies).toBe('/stocktake/discrepancies');
    expect(ROUTES.auditLog).toBe('/audit-log');
    expect(ROUTES.userPermissions).toBe('/audit-log/permissions');
  });
});
