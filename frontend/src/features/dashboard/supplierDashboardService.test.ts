import { describe, expect, it, vi } from 'vitest';
import { api } from '../../services/api';
import { getSupplierDashboard, isSupplierDashboardResponse } from './supplierDashboardService';

vi.mock('../../services/api', () => ({ api: { get: vi.fn() } }));

const scopedPayload = {
  scopeLabel: 'Nhà cung cấp: NCC XYZ (KH0034) · Chưa có dữ liệu đơn hàng',
  kpis: [], pendingTasks: [], activities: [],
};

describe('supplier dashboard: dữ liệu theo tài khoản', () => {
  it('không chấp nhận dữ liệu Dashboard kho chung', () => {
    expect(isSupplierDashboardResponse({ ...scopedPayload, scopeLabel: 'Các kho trong hệ thống' })).toBe(false);
  });

  it('chấp nhận empty state của riêng nhà cung cấp', () => {
    expect(isSupplierDashboardResponse(scopedPayload)).toBe(true);
  });

  it('chấp nhận dòng đơn nhập có số lượng, mã lô, đơn giá và thành tiền', () => {
    const detailed = {
      ...scopedPayload,
      activities: [{
        id: 'order-1', code: 'PNK-001', kindLabel: 'Nhập mua',
        timeLabel: '14/11/2026', description: 'Mua vật tư', statusLabel: 'Đã nhận',
        lines: [{
          id: 'line-1', materialCode: 'VT001', materialName: 'Vật tư A',
          lotCode: 'LO-01', quantity: 5, unitPrice: 12000, amount: 60000,
        }],
      }],
    };
    expect(isSupplierDashboardResponse(detailed)).toBe(true);
  });

  it('từ chối dòng đơn nhập sai kiểu dữ liệu', () => {
    const malformed = {
      ...scopedPayload,
      activities: [{
        id: 'order-1', code: 'PNK-001', kindLabel: 'Nhập mua',
        timeLabel: '14/11/2026', description: 'Mua vật tư', statusLabel: 'Đã nhận',
        lines: [{ quantity: '5', unitPrice: 12000 }],
      }],
    };
    expect(isSupplierDashboardResponse(malformed)).toBe(false);
  });

  it('chỉ truyền khoảng ngày lên API; không tự gửi partnerId hoặc role', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: scopedPayload });
    const response = await getSupplierDashboard({ startDate: '2026-11-01', endDate: '2026-11-30' });
    expect(response.scopeLabel).toContain('Nhà cung cấp:');
    expect(api.get).toHaveBeenCalledWith('/dashboard', {
      params: { startDate: '2026-11-01', endDate: '2026-11-30' },
    });
  });
});
