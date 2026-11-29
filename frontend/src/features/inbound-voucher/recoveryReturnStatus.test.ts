/**
 * HỒI QUY BA 2026-11-29 (lần 2) — nhãn trạng thái PHIẾU THU HỒI.
 *
 * Vì sao cần file test riêng:
 *  `PENDING_PROCESSING` là mã thô trong DB (`material_returns.status`).
 *  Trước đây nó bị hiển thị thẳng ở Nhật Ký Nhập – Xuất -> kế toán không
 *  hiểu là gì. Nay phải hiển thị **"Thu hồi"** và ĐỒNG BỘ ở cả 3 màn:
 *  - `/inventory/journal`  (Nhật Ký Nhập – Xuất)
 *  - `/inbound-voucher`   (Bảng kê phiếu nhập kho)
 *  - `/audit-log`          (Nhật ký hoạt động)
 *
 * Nguyên tắc: hàm THUẦN, không lộ mã thô cho kế toán, trạng thái lạ ->
 * fallback an toàn (KHÔNG ném lỗi, KHÔNG bịa nhãn).
 */
import { describe, expect, it } from 'vitest';
import {
  RECOVERY_RETURN_STATUS_LABELS,
  RECOVERY_RETURN_STATUS_OPTIONS,
  normalizeRecoveryReturnStatus,
  recoveryReturnStatusDisplay,
  recoveryReturnStatusLabel,
} from './recoveryReturnStatus';

describe('recoveryReturnStatus — nhãn trạng thái phiếu thu hồi', () => {
  it('PENDING_PROCESSING -> "Thu hồi" (KHÔNG lộ mã thô)', () => {
    expect(recoveryReturnStatusLabel('PENDING_PROCESSING')).toBe('Thu hồi');
    expect(recoveryReturnStatusLabel('PENDING_PROCESSING')).not.toContain(
      'PENDING_PROCESSING',
    );
  });

  it('COMPLETED -> "Hoàn thành", CANCELLED -> "Đã hủy"', () => {
    expect(recoveryReturnStatusLabel('COMPLETED')).toBe('Hoàn thành');
    expect(recoveryReturnStatusLabel('CANCELLED')).toBe('Đã hủy');
  });

  it('không phân biệt hoa/thường + trim', () => {
    expect(recoveryReturnStatusLabel('  pending_processing ')).toBe('Thu hồi');
    expect(recoveryReturnStatusLabel('Pending_Processing')).toBe('Thu hồi');
  });

  it('chuẩn hóa các biến thể: DONE/PENDING/IN_PROGRESS/REJECTED', () => {
    expect(normalizeRecoveryReturnStatus('DONE')).toBe('COMPLETED');
    expect(normalizeRecoveryReturnStatus('PENDING')).toBe('PENDING_PROCESSING');
    expect(normalizeRecoveryReturnStatus('IN_PROGRESS')).toBe('PENDING_PROCESSING');
    expect(normalizeRecoveryReturnStatus('REJECTED')).toBe('CANCELLED');
  });

  it('trạng thái lạ / rỗng -> null (KHÔNG bịa nhãn, KHÔNG lộ mã thô)', () => {
    expect(normalizeRecoveryReturnStatus('SOME_WEIRD')).toBeNull();
    expect(normalizeRecoveryReturnStatus('')).toBeNull();
    expect(normalizeRecoveryReturnStatus(null)).toBeNull();
    expect(normalizeRecoveryReturnStatus(undefined)).toBeNull();
    expect(recoveryReturnStatusLabel('SOME_WEIRD')).toBeNull();
    expect(recoveryReturnStatusDisplay('SOME_WEIRD')).toBeNull();
  });

  it('không bao giờ ném lỗi với dữ liệu rác', () => {
    const junk = [0, 1, true, {}, [], () => null];
    for (const value of junk) {
      expect(() => recoveryReturnStatusLabel(value)).not.toThrow();
      expect(() => recoveryReturnStatusDisplay(value)).not.toThrow();
    }
  });

  it('display trả về label + tone hợp lệ', () => {
    expect(recoveryReturnStatusDisplay('PENDING_PROCESSING')).toEqual({
      label: 'Thu hồi',
      tone: 'orange',
    });
    expect(recoveryReturnStatusDisplay('COMPLETED')?.tone).toBe('green');
    expect(recoveryReturnStatusDisplay('CANCELLED')?.tone).toBe('red');
  });

  it('bảng nhãn + danh sách lọc dùng CHUNG một nguồn sự thật', () => {
    expect(RECOVERY_RETURN_STATUS_LABELS.PENDING_PROCESSING.label).toBe(
      'Thu hồi',
    );
    // Danh sách lọc phải khớp nhãn hiển thị -> kế toán không bị lệch.
    const pendingOption = RECOVERY_RETURN_STATUS_OPTIONS.find(
      (option) => option.value === 'PENDING_PROCESSING',
    );
    expect(pendingOption?.label).toBe('Thu hồi');
  });
});
