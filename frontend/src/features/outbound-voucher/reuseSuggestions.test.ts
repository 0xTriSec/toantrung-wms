import { describe, expect, it, vi, beforeEach } from 'vitest';
import { api } from '../../services/api';
import {
  RECOVERY_CONDITION_UNKNOWN,
  filterReusableSuggestions,
  isReusableCondition,
  normalizeRecoveryCondition,
  toOutboundLines,
  type ReuseSuggestion,
} from './reuseSuggestions';

vi.mock('../../services/api', () => ({
  api: { get: vi.fn() },
}));

const getMock = api.get as unknown as ReturnType<typeof vi.fn>;

const makeItem = (
  materialCode: string,
  condition: string,
  quantity = '10.000',
): ReuseSuggestion => ({
  materialCode,
  materialName: `Vật tư ${materialCode}`,
  warehouseCode: 'THUHOI',
  quantity,
  condition,
  note: '',
});

describe('reuseSuggestions (H4)', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  describe('normalizeRecoveryCondition', () => {
    it('chuẩn hoá `usable` và các biến thể legacy', () => {
      expect(normalizeRecoveryCondition('usable')).toBe('usable');
      expect(normalizeRecoveryCondition('USABLE')).toBe('usable');
      expect(normalizeRecoveryCondition(' usable ')).toBe('usable');
      expect(normalizeRecoveryCondition('TOT')).toBe('usable');
      expect(normalizeRecoveryCondition('TAI_SU_DUNG')).toBe('usable');
      expect(normalizeRecoveryCondition('GOOD')).toBe('usable');
    });

    it('chuẩn hoá `repair` / `discard`', () => {
      expect(normalizeRecoveryCondition('repair')).toBe('repair');
      expect(normalizeRecoveryCondition('BROKEN')).toBe('repair');
      expect(normalizeRecoveryCondition('discard')).toBe('discard');
      expect(normalizeRecoveryCondition('SCRAP')).toBe('discard');
    });

    it('trả null cho giá trị lạ / rỗng', () => {
      expect(normalizeRecoveryCondition(undefined)).toBeNull();
      expect(normalizeRecoveryCondition(null)).toBeNull();
      expect(normalizeRecoveryCondition('')).toBeNull();
      expect(normalizeRecoveryCondition('CHUA_QC')).toBeNull();
      expect(normalizeRecoveryCondition('XYZ')).toBeNull();
    });
  });

  describe('isReusableCondition', () => {
    it('chỉ `usable` mới đủ điều kiện tái sử dụng', () => {
      expect(isReusableCondition('usable')).toBe(true);
      expect(isReusableCondition('repair')).toBe(false);
      expect(isReusableCondition('discard')).toBe(false);
      expect(isReusableCondition(RECOVERY_CONDITION_UNKNOWN)).toBe(false);
    });
  });

  describe('filterReusableSuggestions', () => {
    it('loại `repair` / `discard` / `CHUA_QC`, chỉ giữ `usable`', () => {
      const items = [
        makeItem('A1', 'usable'),
        makeItem('A2', 'repair'),
        makeItem('A3', 'discard'),
        makeItem('A4', 'CHUA_QC'),
        makeItem('A5', 'TOT'),
      ];
      const kept = filterReusableSuggestions(items).map((i) => i.materialCode);
      expect(kept).toEqual(['A1', 'A5']);
    });

    it('mảng rỗng -> mảng rỗng', () => {
      expect(filterReusableSuggestions([])).toEqual([]);
    });
  });

  describe('toOutboundLines', () => {
    it('dựng dòng { materialCode, quantity } từ gợi ý', () => {
      expect(toOutboundLines([makeItem('A1', 'usable', '5.000')])).toEqual([
        { materialCode: 'A1', quantity: '5.000' },
      ]);
    });

    it('bỏ dòng thiếu mã / thiếu số lượng / số lượng <= 0', () => {
      const items = [
        makeItem('', 'usable', '5'),
        makeItem('B1', 'usable', ''),
        makeItem('B2', 'usable', '0'),
        makeItem('B3', 'usable', '-1'),
        makeItem('B4', 'usable', '3'),
      ];
      expect(toOutboundLines(items)).toEqual([
        { materialCode: 'B4', quantity: '3' },
      ]);
    });

    it('cho phép ghi đè cách tính số lượng', () => {
      expect(
        toOutboundLines([makeItem('A1', 'usable', '5.000')], () => '1'),
      ).toEqual([{ materialCode: 'A1', quantity: '1' }]);
    });
  });
});
