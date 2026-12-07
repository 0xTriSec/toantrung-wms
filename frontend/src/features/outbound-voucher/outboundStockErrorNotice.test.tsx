import { describe, expect, it } from 'vitest';

import { describeApiError, describeApiIssue } from './outboundVoucherApi';

/**
 * BA 2026-12-06: yêu cầu thông báo "Tồn kho không đủ cho vật tư" hiển thị TO và
 * RÕ hơn để kế toán dễ nhìn thấy.
 *
 * Ràng buộc: KHÔNG đổi API / contract lỗi của BE — chỉ diễn giải lại nội dung
 * lỗi để UI hiển thị nổi bật (tiêu đề lớn + màu đỏ + gợi ý xử lý).
 *
 * Lỗi 409 `INSUFFICIENT_STOCK` là lỗi chặn nghiệp vụ: kế toán phải nhìn thấy
 * ngay, không được lẫn vào dải thông báo thông thường.
 */

function insufficientStockError() {
  return {
    response: {
      status: 409,
      data: {
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
        message: 'Tồn kho không đủ cho vật tư A100',
      },
    },
    message: 'Request failed with status code 409',
  };
}

describe('describeApiIssue — lỗi tồn kho không đủ (409 INSUFFICIENT_STOCK)', () => {
  it('phân loại là lỗi (error) để UI hiển thị đỏ + to', () => {
    const issue = describeApiIssue(insufficientStockError());
    expect(issue.kind).toBe('error');
  });

  it('giữ nguyên message của BE để không đổi contract', () => {
    const issue = describeApiIssue(insufficientStockError());
    expect(issue.text).toBe('Tồn kho không đủ cho vật tư A100');
  });

  it('có tiêu đề lớn để kế toán nhìn thấy ngay', () => {
    const issue = describeApiIssue(insufficientStockError());
    expect(issue.title).toBe('TỒN KHO KHÔNG ĐỦ');
  });

  it('kèm gợi ý xử lý cho kế toán', () => {
    const issue = describeApiIssue(insufficientStockError());
    expect(issue.hint).toContain('kiểm tra lại tồn kho');
  });

  it('mọi lỗi 409 đều được coi là lỗi chặn nghiệp vụ (kể cả khi thiếu code)', () => {
    const issue = describeApiIssue({
      response: { status: 409, data: { message: 'Xung đột dữ liệu' } },
    });
    expect(issue.kind).toBe('error');
    expect(issue.text).toBe('Xung đột dữ liệu');
  });
});

describe('describeApiIssue — lỗi khác', () => {
  it('403 -> lỗi "KHÔNG ĐỦ QUYỀN" kèm gợi ý', () => {
    const issue = describeApiIssue({
      response: { status: 403, data: { message: 'Bạn không có quyền duyệt phiếu này.' } },
    });
    expect(issue.kind).toBe('error');
    expect(issue.title).toBe('KHÔNG ĐỦ QUYỀN');
    expect(issue.hint).toContain('Quản trị viên');
  });

  it('429 -> lỗi "QUÁ NHIỀU LẦN THỬ"', () => {
    const issue = describeApiIssue({
      response: { status: 429, data: { message: 'Too many requests' } },
    });
    expect(issue.title).toBe('QUÁ NHIỀU LẦN THỬ');
  });

  it('lỗi không xác định -> vẫn là lỗi nhưng không có tiêu đề lớn', () => {
    const issue = describeApiIssue(new Error('mạng lỗi'));
    expect(issue.kind).toBe('error');
    expect(issue.title).toBeUndefined();
    expect(issue.text).toBe('mạng lỗi');
  });
});

describe('describeApiError — không đổi hành vi cũ (tương thích ngược)', () => {
  it('trả về message của BE khi có', () => {
    expect(describeApiError(insufficientStockError())).toBe(
      'Tồn kho không đủ cho vật tư A100',
    );
  });

  it('giữ nguyên thông điệp mặc định khi lỗi không xác định', () => {
    expect(describeApiError(undefined)).toBe(
      'Không thể thực hiện thao tác với phiếu xuất.',
    );
  });

  it('giữ nguyên mapping mã lỗi cũ', () => {
    expect(
      describeApiError({
        response: { data: { code: 'OUTBOUND_NOT_DRAFT' } },
      }),
    ).toBe('Phiếu không còn ở trạng thái nháp.');
  });
});
