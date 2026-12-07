import { describe, it, expect } from 'vitest';
import { getStocktakeAccess } from './Stocktake';
import { stocktakeErrorMessage } from './stocktakeApi';

// Khóa đúng BA §4 + authorization-matrix:
// - Kế toán kho (stocktake:manage) được tạo/nhập/giải trình, KHÔNG được duyệt.
// - Kế toán tổng hợp / Giám đốc (manage + approve) mới được duyệt.
// - BA 2026-12-06: approve KHÔNG còn chỉ đổi trạng thái — duyệt chênh lệch
//   GHI BÚT TOÁN ĐIỀU CHỈNH để tồn hệ thống bằng số thực kiểm (BR-010).

describe('stocktake access theo 2 vai trò', () => {
  it('Kế toán kho (manage): xem/tạo/nhập/giải trình, không duyệt', () => {
    expect(getStocktakeAccess(['stocktake:manage'])).toEqual({
      canView: true,
      canCreate: true,
      canUpload: true,
      canCount: true,
      canExplain: true,
      canAdjust: false,
    });
  });

  it('Kế toán tổng hợp (manage + approve): full, được duyệt', () => {
    const access = getStocktakeAccess(['stocktake:manage', 'stocktake:approve']);
    expect(access.canView).toBe(true);
    expect(access.canCount).toBe(true);
    expect(access.canAdjust).toBe(true);
  });

  it('Chỉ approve mà không có manage: không xem/tạo/nhập, chỉ duyệt', () => {
    expect(getStocktakeAccess(['stocktake:approve'])).toEqual({
      canView: false,
      canCreate: false,
      canUpload: false,
      canCount: false,
      canExplain: false,
      canAdjust: true,
    });
  });

  it('Không quyền: chặn toàn bộ màn hình kiểm kê', () => {
    const access = getStocktakeAccess([]);
    expect(access.canView).toBe(false);
    expect(access.canCreate).toBe(false);
    expect(access.canCount).toBe(false);
    expect(access.canAdjust).toBe(false);
  });
});

describe('stocktake live backend', () => {
  it('503 backend chưa sẵn sàng -> báo lỗi thật, không dùng số giả', () => {
    const parsed = stocktakeErrorMessage({ response: { status: 503, data: {} } });
    expect(parsed.status).toBe(503);
    expect(parsed.message).toMatch(/chưa sẵn sàng/);
  });

  it('403 thiếu quyền -> disable nút, hiện tiếng Việt', () => {
    const parsed = stocktakeErrorMessage({ response: { status: 403, data: {} } });
    expect(parsed.message).toMatch(/không có quyền/);
  });

  it('409 xung đột (ALREADY_COUNTED / ghi trùng) -> báo rõ không đếm lại được', () => {
    const parsed = stocktakeErrorMessage({
      response: { status: 409, data: { code: 'ALREADY_COUNTED' } },
    });
    expect(parsed.code).toBe('ALREADY_COUNTED');
    // BA 2026-12-06: thông báo riêng cho mã lỗi đã biết, rõ hơn chung
    // chung "xung đột" -> yêu cầu tải lại.
    expect(parsed.message).toMatch(/đã kiểm đếm/);
  });

  it('BA 2026-12-06: 409 STOCKTAKE_LOCKED -> báo rõ đợt đã khóa', () => {
    const parsed = stocktakeErrorMessage({
      response: { status: 409, data: { code: 'STOCKTAKE_LOCKED' } },
    });
    expect(parsed.code).toBe('STOCKTAKE_LOCKED');
    expect(parsed.message).toMatch(/đã khóa/i);
  });

  it('BA 2026-12-06: 409 INSUFFICIENT_STOCK khi duyệt -> báo rõ tồn không đủ', () => {
    const parsed = stocktakeErrorMessage({
      response: { status: 409, data: { code: 'INSUFFICIENT_STOCK' } },
    });
    expect(parsed.code).toBe('INSUFFICIENT_STOCK');
    expect(parsed.message).toMatch(/không đủ/i);
  });

  it('BA 2026-12-06: 409 DISCREPANCY_REASON_REQUIRED -> báo rõ thiếu lý do', () => {
    const parsed = stocktakeErrorMessage({
      response: { status: 409, data: { code: 'DISCREPANCY_REASON_REQUIRED' } },
    });
    expect(parsed.code).toBe('DISCREPANCY_REASON_REQUIRED');
    expect(parsed.message).toMatch(/lý do/i);
  });

  it('mất mạng -> báo không kết nối backend, giữ dữ liệu Asia chỉ đối chiếu', () => {
    const parsed = stocktakeErrorMessage(new Error('Network Error'));
    expect(parsed.message).toMatch(/Không kết nối/);
  });
});
