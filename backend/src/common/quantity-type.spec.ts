import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_QUANTITY_TYPE,
  QUANTITY_TYPES,
  assertQuantityAllowed,
  hasFractionalPart,
  normalizeQuantityType,
} from './quantity-type';

describe('quantity-type helpers', () => {
  describe('normalizeQuantityType', () => {
    it('defaults to INTEGER for unknown/empty values', () => {
      expect(normalizeQuantityType(undefined)).toBe(DEFAULT_QUANTITY_TYPE);
      expect(normalizeQuantityType(null)).toBe('INTEGER');
      expect(normalizeQuantityType('')).toBe('INTEGER');
      expect(normalizeQuantityType('  ')).toBe('INTEGER');
      expect(normalizeQuantityType('FLOAT')).toBe('INTEGER');
      expect(normalizeQuantityType('3')).toBe('INTEGER');
    });

    it('accepts known types case-insensitively', () => {
      expect(normalizeQuantityType('INTEGER')).toBe('INTEGER');
      expect(normalizeQuantityType('integer')).toBe('INTEGER');
      expect(normalizeQuantityType(' Decimal ')).toBe('DECIMAL');
      expect(normalizeQuantityType('DECIMAL')).toBe('DECIMAL');
      expect(QUANTITY_TYPES).toEqual(['INTEGER', 'DECIMAL']);
    });
  });

  describe('hasFractionalPart', () => {
    it('detects fractional and trailing-zero values', () => {
      expect(hasFractionalPart(new Prisma.Decimal('5'))).toBe(false);
      expect(hasFractionalPart(new Prisma.Decimal('5.000'))).toBe(false);
      expect(hasFractionalPart(new Prisma.Decimal('0'))).toBe(false);
      expect(hasFractionalPart(new Prisma.Decimal('5.5'))).toBe(true);
      expect(hasFractionalPart(new Prisma.Decimal('0.001'))).toBe(true);
      expect(hasFractionalPart(new Prisma.Decimal('5.0001'))).toBe(true);
    });
  });

  describe('assertQuantityAllowed', () => {
    it('accepts integer quantities for INTEGER materials', () => {
      const v = assertQuantityAllowed('5', 'INTEGER');
      expect(v.equals(new Prisma.Decimal(5))).toBe(true);
      expect(v.equals(new Prisma.Decimal('5.000'))).toBe(true);
    });

    it('rejects fractional quantity for INTEGER materials with 400 QUANTITY_MUST_BE_INTEGER', () => {
      try {
        assertQuantityAllowed('5.5', 'INTEGER');
        throw new Error('expected throw');
      } catch (e) {
        expect(e).toBeInstanceOf(BadRequestException);
        const res = (e as BadRequestException).getResponse() as { code: string; message: string };
        expect(res.code).toBe('QUANTITY_MUST_BE_INTEGER');
        expect(res.message).toContain('nguyên');
      }
    });

    it('includes material code and line label in the error message', () => {
      try {
        assertQuantityAllowed('5.5', 'INTEGER', { materialCode: 'NHOMTHANH', lineLabel: 'dòng 3' });
        throw new Error('expected throw');
      } catch (e) {
        const res = (e as BadRequestException).getResponse() as { code: string; message: string };
        expect(res.code).toBe('QUANTITY_MUST_BE_INTEGER');
        expect(res.message).toContain('NHOMTHANH');
        expect(res.message).toContain('dòng 3');
      }
    });

    it('accepts fractional quantities for DECIMAL materials', () => {
      const v = assertQuantityAllowed('5.5', 'DECIMAL');
      expect(v.equals(new Prisma.Decimal('5.5'))).toBe(true);
    });

    it('accepts up to 3 decimal places and rejects more', () => {
      expect(assertQuantityAllowed('0.001', 'DECIMAL').equals(new Prisma.Decimal('0.001'))).toBe(true);
      expect(() => assertQuantityAllowed('0.0001', 'DECIMAL')).toThrow(BadRequestException);
    });

    it('rejects non-numeric, zero and negative quantities', () => {
      for (const bad of ['abc', '0', '-1', '1e5', '1.2.3', '']) {
        try {
          assertQuantityAllowed(bad, 'DECIMAL');
          throw new Error(`expected throw for ${bad}`);
        } catch (e) {
          expect(e).toBeInstanceOf(BadRequestException);
          const res = (e as BadRequestException).getResponse() as { code: string };
          expect(res.code).toBe('INVALID_QUANTITY');
        }
      }
    });

    it('does not drift on decimal arithmetic', () => {
      const a = assertQuantityAllowed('0.1', 'DECIMAL');
      const b = assertQuantityAllowed('0.2', 'DECIMAL');
      expect(a.plus(b).toString()).toBe('0.3');
      expect(a.plus(b).equals(new Prisma.Decimal('0.3'))).toBe(true);
    });
  });
});
