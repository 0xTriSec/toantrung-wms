import { describe, expect, it } from 'vitest';
import {
  canTransitionInboundStatus,
  inboundStatusLabel,
  nextInboundActions,
  normalizeInboundStatus,
} from './inboundLifecycle';
import { lineAmount, totalAmount } from './PurchaseMaterialList';

describe('BA 2026-11-22: đơn mua -> vòng đời nhập kho', () => {
  it('chuẩn hóa trạng thái legacy PENDING về DRAFT', () => {
    expect(normalizeInboundStatus('PENDING')).toBe('DRAFT');
    expect(normalizeInboundStatus('draft')).toBe('DRAFT');
    expect(normalizeInboundStatus('ORDERED')).toBe('ORDERED');
    expect(normalizeInboundStatus('DELIVERING')).toBe('DELIVERING');
  });

  it('luồng DRAFT -> ORDERED -> DELIVERING -> CONFIRMED hợp lệ', () => {
    expect(canTransitionInboundStatus('DRAFT', 'ORDERED')).toBe(true);
    expect(canTransitionInboundStatus('ORDERED', 'DELIVERING')).toBe(true);
    expect(canTransitionInboundStatus('DELIVERING', 'CONFIRMED')).toBe(true);
  });

  it('thiếu SL / QC chưa đạt thì trả về nháp, không ghi tồn', () => {
    // DELIVERING -> ORDERED là đường quay về nháp để xử lý tiếp.
    expect(canTransitionInboundStatus('DELIVERING', 'ORDERED')).toBe(true);
    expect(canTransitionInboundStatus('ORDERED', 'DRAFT')).toBe(true);
    // Không được nhảy cóc DRAFT -> DELIVERING / DRAFT -> CONFIRMED.
    expect(canTransitionInboundStatus('DRAFT', 'DELIVERING')).toBe(false);
    expect(canTransitionInboundStatus('DRAFT', 'CONFIRMED')).toBe(false);
    expect(canTransitionInboundStatus('ORDERED', 'CONFIRMED')).toBe(false);
  });

  it('nhãn bảng kê đúng quy trình NCC', () => {
    expect(inboundStatusLabel('DRAFT')).toBe('Nháp');
    expect(inboundStatusLabel('ORDERED')).toBe('NCC đã nhận đơn');
    expect(inboundStatusLabel('DELIVERING')).toBe('Chờ kiểm nhận');
    expect(inboundStatusLabel('CONFIRMED')).toBe('Nhập kho thành công');
  });

  it('nút hành động tiếp theo đúng vòng đời (phía KHO gọn, không bấm hộ NCC)', () => {
    expect(nextInboundActions('DRAFT')).toEqual([
      { label: 'Gửi NCC nhận đơn', status: 'ORDERED' },
    ]);
    // ORDERED: chờ NCC bấm "Giao hàng" bên cổng NCC -> kho KHÔNG có nút.
    expect(nextInboundActions('ORDERED')).toEqual([]);
    expect(nextInboundActions('DELIVERING').map((a) => a.status)).toEqual([
      'CONFIRMED',
      'ORDERED',
    ]);
    expect(nextInboundActions('CONFIRMED')).toEqual([]);
  });

  it('thành tiền = số lượng x đơn giá, tổng tiền cộng dồn', () => {
    expect(lineAmount({ quantity: 10, unitPrice: 12500 } as never)).toBe(125000);
    expect(
      totalAmount([
        { quantity: 10, unitPrice: 12500 },
        { quantity: 2, unitPrice: 5000 },
      ] as never),
    ).toBe(135000);
    // Thiếu đơn giá thì coi như 0, không NaN.
    expect(lineAmount({ quantity: 5 } as never)).toBe(0);
  });
});
