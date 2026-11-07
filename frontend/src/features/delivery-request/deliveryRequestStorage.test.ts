import { beforeEach, describe, expect, it } from 'vitest';
import { changeRequestStatus, createRequest, readRequests } from './deliveryRequestStorage';

const validInput = {
  supplier: 'M00325 · Công ty Thiết bị Hiển thị',
  requestedDate: '2026-11-07',
  expectedDate: '2026-11-10',
  warehouse: 'KCTY',
  note: 'Giao hàng theo kế hoạch',
  lines: [{
    materialCode: 'N_A35',
    materialName: 'Bộ xử lý Colorlight A35',
    unit: 'Bộ',
    quantity: 5,
  }],
};

describe('Yêu cầu giao hàng', () => {
  beforeEach(() => localStorage.clear());

  it('đọc dữ liệu mẫu mà không tự ghi vào bộ nhớ', () => {
    expect(readRequests()).toHaveLength(1);
    expect(localStorage.getItem('wms_delivery_requests_v1')).toBeNull();
  });

  it('theo dõi yêu cầu từ vừa tạo, đang giao đến hoàn thành', () => {
    const request = createRequest(validInput);
    expect(request.status).toBe('new');
    expect(request.code).toMatch(/^YCG-20261107-/);

    changeRequestStatus(request, 'delivering');
    const delivering = readRequests().find((item) => item.id === request.id)!;
    expect(delivering.status).toBe('delivering');
    changeRequestStatus(delivering, 'completed');
    expect(readRequests().find((item) => item.id === request.id)?.status).toBe('completed');
  });

  it('chặn ngày không hợp lệ và yêu cầu hủy thiếu lý do', () => {
    expect(() => createRequest({
      ...validInput,
      expectedDate: '2026-11-01',
    })).toThrow();

    const request = createRequest(validInput);
    expect(() => changeRequestStatus(request, 'cancelled')).toThrow(/lý do/i);
  });

  it('lưu lý do khi hủy yêu cầu', () => {
    const request = createRequest(validInput);
    changeRequestStatus(request, 'cancelled', 'Không còn nhu cầu');

    expect(readRequests().find((item) => item.id === request.id)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Không còn nhu cầu',
    });
  });
});
