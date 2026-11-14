import { describe, it, expect } from 'vitest';
import { getStocktakeAccess } from './Stocktake';
import { stocktakeErrorMessage } from './stocktakeApi';

// Khóa đúng BA §4 + authorization-matrix:
// - Kế toán kho (stocktake:manage) được tạo/nhập/giải trình, KHÔNG được duyệt.
// - Kế toán tổng hợp (manage + approve) mới được duyệt.
// - Kiểm kê không tự điều chỉnh tồn: approve chỉ đổi PENDING_APPROVAL -> APPROVED.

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

describe('stocktake dual-mode live/offline', () => {
  it('503 backend chưa sẵn sàng -> rơi về demo offline, không ngụy trang tồn = 0', () => {
    const parsed = stocktakeErrorMessage({ response: { status: 503, data: {} } });
    expect(parsed.status).toBe(503);
    expect(parsed.message).toMatch(/chưa sẵn sàng/);
  });

  it('403 thiếu quyền -> disable nút, hiện tiếng Việt', () => {
    const parsed = stocktakeErrorMessage({ response: { status: 403, data: {} } });
    expect(parsed.message).toMatch(/không có quyền/);
  });

  it('409 xung đột (ALREADY_COUNTED / ghi trùng) -> yêu cầu tải lại', () => {
    const parsed = stocktakeErrorMessage({
      response: { status: 409, data: { code: 'ALREADY_COUNTED' } },
    });
    expect(parsed.code).toBe('ALREADY_COUNTED');
    expect(parsed.message).toMatch(/xung đột/);
  });

  it('mất mạng -> báo không kết nối backend, giữ dữ liệu Asia chỉ đối chiếu', () => {
    const parsed = stocktakeErrorMessage(new Error('Network Error'));
    expect(parsed.message).toMatch(/Không kết nối/);
  });
});
