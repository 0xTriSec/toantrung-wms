import { describe, expect, it } from 'vitest';

import {
  CONDITION_OPTIONS,
  DEFAULT_RECEIPT_TYPE,
  DISABLED_RECEIPT_TYPES,
  RECOVERY_CONDITION_OPTIONS,
  RECOVERY_WAREHOUSE_CODE,
  RECEIPT_TYPE_OPTIONS,
  isAllowedReceiptType,
  isRecoveryCondition,
  isRecoveryWarehouse,
  normalizeCondition,
  normalizeReceiptType,
  receiptTypeLabel,
} from './receiptTypes';

/**
 * Hồi quy BA 2026-11-29: bỏ 2 lựa chọn "Nhập vật tư thu hồi" và
 * "Nhập vật tư dư trả lại" khỏi dropdown "Loại nhập".
 */
describe('Danh mục loại nhập — bỏ 2 lựa chọn (BA 2026-11-29)', () => {
  it('không còn "Nhập vật tư thu hồi" trong danh mục', () => {
    expect(
      RECEIPT_TYPE_OPTIONS.some((option) => option.label === 'Nhập vật tư thu hồi'),
    ).toBe(false);
    // Dùng biến string để TS không báo "no overlap" (mã đã bị bỏ khỏi union).
    const removed: string = 'recovered';
    expect(RECEIPT_TYPE_OPTIONS.some((option) => option.value === removed)).toBe(false);
  });

  it('không còn "Nhập vật tư dư trả lại" trong danh mục', () => {
    expect(
      RECEIPT_TYPE_OPTIONS.some((option) => option.label === 'Nhập vật tư dư trả lại'),
    ).toBe(false);
    const removed: string = 'return';
    expect(RECEIPT_TYPE_OPTIONS.some((option) => option.value === removed)).toBe(false);
  });

  it('giữ nguyên 4 loại nhập còn lại', () => {
    expect(RECEIPT_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      'purchase',
      'production',
      'warranty',
      'other',
    ]);
  });

  it('giữ nguyên nhãn và thứ tự hiển thị', () => {
    expect(RECEIPT_TYPE_OPTIONS.map((option) => option.label)).toEqual([
      'Nhập mua',
      'Nhập thành phẩm',
      'Nhập hàng bảo hành thay thế',
      'Nhập khác',
    ]);
  });

  it('ghi nhận 2 loại bị cấm để nhận diện dữ liệu cũ', () => {
    expect(DISABLED_RECEIPT_TYPES).toEqual(['return', 'recovered']);
  });
});

describe('isAllowedReceiptType', () => {
  it('chấp nhận 4 loại hợp lệ', () => {
    expect(isAllowedReceiptType('purchase')).toBe(true);
    expect(isAllowedReceiptType('production')).toBe(true);
    expect(isAllowedReceiptType('warranty')).toBe(true);
    expect(isAllowedReceiptType('other')).toBe(true);
  });

  it('từ chối 2 loại đã bỏ', () => {
    expect(isAllowedReceiptType('recovered')).toBe(false);
    expect(isAllowedReceiptType('return')).toBe(false);
  });

  it('từ chối giá trị rỗng / không phải chuỗi', () => {
    expect(isAllowedReceiptType(undefined)).toBe(false);
    expect(isAllowedReceiptType(null)).toBe(false);
    expect(isAllowedReceiptType('')).toBe(false);
    expect(isAllowedReceiptType(123)).toBe(false);
    expect(isAllowedReceiptType({})).toBe(false);
  });
});

describe('normalizeReceiptType — dữ liệu cũ trong localStorage', () => {
  it('giữ nguyên loại hợp lệ', () => {
    expect(normalizeReceiptType('purchase')).toBe('purchase');
    expect(normalizeReceiptType('production')).toBe('production');
    expect(normalizeReceiptType('warranty')).toBe('warranty');
    expect(normalizeReceiptType('other')).toBe('other');
  });

  it('hạ "recovered" về loại hợp lệ', () => {
    expect(normalizeReceiptType('recovered')).toBe(DEFAULT_RECEIPT_TYPE);
  });

  it('hạ "return" về loại hợp lệ', () => {
    expect(normalizeReceiptType('return')).toBe(DEFAULT_RECEIPT_TYPE);
  });

  it('hạ giá trị rỗng / rác về mặc định', () => {
    expect(normalizeReceiptType(undefined)).toBe(DEFAULT_RECEIPT_TYPE);
    expect(normalizeReceiptType(null)).toBe(DEFAULT_RECEIPT_TYPE);
    expect(normalizeReceiptType('')).toBe(DEFAULT_RECEIPT_TYPE);
    expect(normalizeReceiptType('rac')).toBe('purchase');
  });
});

describe('normalizeCondition — tình trạng của phiếu vật tư thu hồi cũ', () => {
  it('giữ nguyên tình trạng hợp lệ', () => {
    expect(normalizeCondition('good')).toBe('good');
    expect(normalizeCondition('damaged')).toBe('damaged');
    expect(normalizeCondition('other')).toBe('other');
  });

  it('quy đổi usable -> good', () => {
    expect(normalizeCondition('usable')).toBe('good');
  });

  it('quy đổi repair -> damaged', () => {
    expect(normalizeCondition('repair')).toBe('damaged');
  });

  it('quy đổi discard -> other', () => {
    expect(normalizeCondition('discard')).toBe('other');
  });

  it('trả undefined cho giá trị rỗng / không hợp lệ', () => {
    expect(normalizeCondition(undefined)).toBeUndefined();
    expect(normalizeCondition(null)).toBeUndefined();
    expect(normalizeCondition('')).toBeUndefined();
    expect(normalizeCondition('rac')).toBeUndefined();
  });
});

describe('CONDITION_OPTIONS', () => {
  it('chỉ còn 3 tình trạng phiếu nhập thông thường', () => {
    expect(CONDITION_OPTIONS.map((option) => option.value)).toEqual([
      'good',
      'damaged',
      'other',
    ]);
  });
});

describe('receiptTypeLabel — bảng lịch sử', () => {
  it('trả nhãn tiếng Việt cho mã hợp lệ', () => {
    expect(receiptTypeLabel('purchase')).toBe('Nhập mua');
    expect(receiptTypeLabel('production')).toBe('Nhập thành phẩm');
    expect(receiptTypeLabel('warranty')).toBe('Nhập hàng bảo hành thay thế');
    expect(receiptTypeLabel('other')).toBe('Nhập khác');
  });

  it('giữ nguyên nhãn lịch sử dạng chữ', () => {
    expect(receiptTypeLabel('Mua hàng')).toBe('Mua hàng');
    expect(receiptTypeLabel('Nhập thành phẩm')).toBe('Nhập thành phẩm');
  });

  it('trả "—" khi rỗng', () => {
    expect(receiptTypeLabel(undefined)).toBe('—');
    expect(receiptTypeLabel(null)).toBe('—');
    expect(receiptTypeLabel('')).toBe('—');
  });
});

/* -------------------------------------------------------------------------- */
/* Kho thu hồi (BA 2026-11-29)                                                 */
/* -------------------------------------------------------------------------- */

describe('isRecoveryWarehouse — nhận diện kho thu hồi', () => {
  it('nhận diện kho THUHOI', () => {
    expect(isRecoveryWarehouse('THUHOI')).toBe(true);
    expect(RECOVERY_WAREHOUSE_CODE).toBe('THUHOI');
  });

  it('không phân biệt hoa/thường và khoảng trắng', () => {
    expect(isRecoveryWarehouse('thuhoi')).toBe(true);
    expect(isRecoveryWarehouse(' ThuHoi ')).toBe(true);
  });

  it('không nhận diện các kho khác', () => {
    expect(isRecoveryWarehouse('KCTY')).toBe(false);
    expect(isRecoveryWarehouse('KHOTP')).toBe(false);
    expect(isRecoveryWarehouse('KHAC')).toBe(false);
    expect(isRecoveryWarehouse('KHOBH')).toBe(false);
  });

  it('trả false cho giá trị rỗng / không hợp lệ', () => {
    expect(isRecoveryWarehouse(undefined)).toBe(false);
    expect(isRecoveryWarehouse(null)).toBe(false);
    expect(isRecoveryWarehouse('')).toBe(false);
    expect(isRecoveryWarehouse(123)).toBe(false);
  });
});

describe('RECOVERY_CONDITION_OPTIONS — tình trạng vật tư thu hồi', () => {
  it('có 3 tình trạng đúng nghiệp vụ', () => {
    expect(RECOVERY_CONDITION_OPTIONS.map((option) => option.value)).toEqual([
      'usable',
      'repair',
      'discard',
    ]);
  });

  it('khác bộ tình trạng phiếu nhập thông thường', () => {
    expect(RECOVERY_CONDITION_OPTIONS.map((o) => o.value)).not.toContain('good');
    expect(CONDITION_OPTIONS.map((o) => o.value)).not.toContain('usable');
  });
});

describe('isRecoveryCondition', () => {
  it('chấp nhận 3 tình trạng thu hồi', () => {
    expect(isRecoveryCondition('usable')).toBe(true);
    expect(isRecoveryCondition('repair')).toBe(true);
    expect(isRecoveryCondition('discard')).toBe(true);
  });

  it('từ chối tình trạng của phiếu nhập thường', () => {
    expect(isRecoveryCondition('good')).toBe(false);
    expect(isRecoveryCondition('damaged')).toBe(false);
  });

  it('từ chối giá trị rỗng / không hợp lệ', () => {
    expect(isRecoveryCondition(undefined)).toBe(false);
    expect(isRecoveryCondition('')).toBe(false);
  });
});
