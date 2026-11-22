import { describe, expect, it } from 'vitest';
import { isDuplicateLine, isKnownMaterial, lineKey, normalizeCode, validateCreateLines } from './stocktakeCreate';

describe('stocktake G3 form tao dot (R5)', () => {
  it('chuan hoa ma: trim + hoa', () => {
    expect(normalizeCode('  n_a35 ')).toBe('N_A35');
  });
  it('khoa trung: cung vat tu + cung lo', () => {
    const lines = [{ materialCode: 'N_A35', batchCode: undefined }];
    expect(isDuplicateLine(lines, { materialCode: 'n_a35 ', batchCode: undefined })).toBe(true);
    expect(isDuplicateLine(lines, { materialCode: 'N_A35', batchCode: 'L1' })).toBe(false);
  });
  it('khoa trung phan biet lo', () => {
    expect(lineKey({ materialCode: 'A', batchCode: 'L1' })).not.toBe(lineKey({ materialCode: 'A' }));
  });
  it('ma go tay ngoai danh muc bi tu choi', () => {
    expect(isKnownMaterial('N_A35', ['N_A35', 'VT01'])).toBe(true);
    expect(isKnownMaterial('LA-001', ['N_A35'])).toBe(false);
  });
  it('validate: toi thieu 1 dong, toi da 500, khong trung', () => {
    expect(validateCreateLines([])).toMatch(/ít nhất một/);
    expect(validateCreateLines(Array.from({ length: 501 }, (_, i) => ({ materialCode: `M${i}` })))).toMatch(/500/);
    expect(
      validateCreateLines([
        { materialCode: 'A' },
        { materialCode: 'a ' },
      ]),
    ).toMatch(/trùng/);
    expect(validateCreateLines([{ materialCode: 'A' }])).toBeNull();
  });
});
