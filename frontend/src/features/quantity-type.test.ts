import { describe, expect, it } from 'vitest';
import {
  DECIMAL_MAX_SCALE,
  isQuantityAllowed,
  normalizeQuantityType,
  normalizeQuantityValue,
  quantityErrorMessage,
  quantityPrecision,
} from './quantity-type';

describe('quantity-type (H1)', () => {
  describe('normalizeQuantityType', () => {
    it('mặc định INTEGER cho giá trị lạ/rỗng', () => {
      expect(normalizeQuantityType(undefined)).toBe('INTEGER');
      expect(normalizeQuantityType(null)).toBe('INTEGER');
      expect(normalizeQuantityType('')).toBe('INTEGER');
      expect(normalizeQuantityType('FLOAT')).toBe('INTEGER');
    });

    it('nhận DECIMAL không phân biệt hoa thường', () => {
      expect(normalizeQuantityType('DECIMAL')).toBe('DECIMAL');
      expect(normalizeQuantityType('decimal')).toBe('DECIMAL');
      expect(normalizeQuantityType(' Decimal ')).toBe('DECIMAL');
    });
  });

  describe('quantityPrecision', () => {
    it('INTEGER -> precision 0, step 1', () => {
      expect(quantityPrecision('INTEGER')).toEqual({ precision: 0, step: 1, isInteger: true });
    });

    it('DECIMAL -> precision 3, step 0.001', () => {
      expect(quantityPrecision('DECIMAL')).toEqual({
        precision: DECIMAL_MAX_SCALE,
        step: 0.001,
        isInteger: false,
      });
    });
  });

  describe('normalizeQuantityValue', () => {
    it('INTEGER: cắt phần thập phân', () => {
      expect(normalizeQuantityValue(5.7, 'INTEGER')).toBe(5);
      expect(normalizeQuantityValue(0.9, 'INTEGER')).toBe(0);
      expect(normalizeQuantityValue(12, 'INTEGER')).toBe(12);
    });

    it('DECIMAL: giữ tối đa 3 chữ số lẻ', () => {
      expect(normalizeQuantityValue(5.5, 'DECIMAL')).toBe(5.5);
      expect(normalizeQuantityValue(0.001, 'DECIMAL')).toBe(0.001);
      expect(normalizeQuantityValue(1.23456, 'DECIMAL')).toBe(1.235);
    });

    it('giữ trạng thái rỗng', () => {
      expect(normalizeQuantityValue('', 'DECIMAL')).toBe('');
      expect(normalizeQuantityValue(null, 'DECIMAL')).toBe('');
      expect(normalizeQuantityValue(undefined, 'DECIMAL')).toBe('');
    });
  });

  describe('isQuantityAllowed', () => {
    it('INTEGER: chỉ nhận số nguyên dương', () => {
      expect(isQuantityAllowed(5, 'INTEGER')).toBe(true);
      expect(isQuantityAllowed(5.5, 'INTEGER')).toBe(false);
      expect(isQuantityAllowed(0, 'INTEGER')).toBe(false);
      expect(isQuantityAllowed(-1, 'INTEGER')).toBe(false);
      expect(isQuantityAllowed('', 'INTEGER')).toBe(false);
    });

    it('DECIMAL: nhận tối đa 3 chữ số lẻ', () => {
      expect(isQuantityAllowed(5.5, 'DECIMAL')).toBe(true);
      expect(isQuantityAllowed(0.001, 'DECIMAL')).toBe(true);
      expect(isQuantityAllowed(0.0001, 'DECIMAL')).toBe(false);
      expect(isQuantityAllowed(0, 'DECIMAL')).toBe(false);
    });
  });

  describe('quantityErrorMessage', () => {
    it('nội dung nhắc đúng loại', () => {
      expect(quantityErrorMessage('INTEGER')).toContain('nguyên');
      expect(quantityErrorMessage('DECIMAL')).toContain('3');
    });
  });
});
