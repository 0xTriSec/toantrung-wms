import { describe, expect, it } from 'vitest';
import {
  formatQuantity,
  isOverAvailable,
  isPositiveQuantity,
  isValidQuantityString,
} from './outboundDomain';

describe('outbound domain rules', () => {
  it('accepts positive decimal quantities', () => {
    expect(isPositiveQuantity(0.5)).toBe(true);
    expect(isPositiveQuantity(1.25)).toBe(true);
    expect(isPositiveQuantity(0)).toBe(false);
    expect(isPositiveQuantity(Number.NaN)).toBe(false);
  });

  it('marks an overstock quantity as a warning condition', () => {
    expect(isOverAvailable(10.5, 10)).toBe(true);
    expect(isOverAvailable(10, 10)).toBe(false);
  });

  it('formats quantity as a BE-compatible decimal string', () => {
    expect(formatQuantity(1)).toBe('1');
    expect(formatQuantity(1.25)).toBe('1.25');
    expect(formatQuantity(1.250)).toBe('1.25');
    expect(formatQuantity(0)).toBe('0');
  });

  it('validates quantity strings against the BE regex', () => {
    expect(isValidQuantityString('1')).toBe(true);
    expect(isValidQuantityString('1.250')).toBe(true);
    expect(isValidQuantityString('0')).toBe(true);
    expect(isValidQuantityString('1.2500')).toBe(false);
    expect(isValidQuantityString('-1')).toBe(false);
    expect(isValidQuantityString('abc')).toBe(false);
    expect(isValidQuantityString('')).toBe(false);
  });
});
