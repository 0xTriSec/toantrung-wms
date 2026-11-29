import { describe, expect, it } from 'vitest';
import {
  buildRecoveryMaterialSuggestions,
  fillMaterialsFromSuggestions,
} from './recoverySuggestions';

/**
 * Hồi quy BA 2026-11-29 — gợi ý vật tư thu hồi theo công trình.
 *
 * Nhu cầu BA: "Công trình đó đã nhập gì? thì hiển thị gợi ý những cái đã
 * nhập đó để thu hồi lại, mình không cần điền thủ công".
 */
describe('buildRecoveryMaterialSuggestions', () => {
  it('chỉ giữ vật tư CÒN thu hồi được (đã xuất − đã thu hồi > 0)', () => {
    const result = buildRecoveryMaterialSuggestions([
      {
        materialCode: 'VT_A',
        materialName: 'Vật tư A',
        unit: 'Cái',
        issuedQuantity: '100.000',
        returnedQuantity: '30.000',
        recoverableQuantity: '70.000',
      },
      {
        materialCode: 'VT_B',
        materialName: 'Vật tư B',
        unit: 'Cái',
        issuedQuantity: '50.000',
        returnedQuantity: '50.000',
        recoverableQuantity: '0.000',
      },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].code).toBe('VT_A');
    expect(result[0].recoverable).toBe(70);
  });

  it('sắp xếp theo số lượng còn thu hồi được giảm dần', () => {
    const result = buildRecoveryMaterialSuggestions([
      { materialCode: 'VT_NHO', recoverableQuantity: '5.000' },
      { materialCode: 'VT_LON', recoverableQuantity: '90.000' },
      { materialCode: 'VT_VUA', recoverableQuantity: '20.000' },
    ]);

    expect(result.map((item) => item.code)).toEqual([
      'VT_LON',
      'VT_VUA',
      'VT_NHO',
    ]);
  });

  it('nhãn hiển thị có tên vật tư + số lượng còn thu hồi', () => {
    const result = buildRecoveryMaterialSuggestions([
      {
        materialCode: 'VT_A',
        materialName: 'Vật tư A',
        recoverableQuantity: '70.000',
      },
    ]);

    expect(result[0].label).toContain('VT_A');
    expect(result[0].label).toContain('Vật tư A');
    expect(result[0].label).toContain('70');
  });

  it('giữ lô gợi ý để thu hồi đúng lô đã xuất', () => {
    const result = buildRecoveryMaterialSuggestions([
      {
        materialCode: 'VT_A',
        recoverableQuantity: '70.000',
        suggestedLotCode: 'LO01',
      },
    ]);

    expect(result[0].lotCode).toBe('LO01');
  });

  it('trả về mảng rong khi không có gợi ý', () => {
    expect(buildRecoveryMaterialSuggestions([])).toEqual([]);
  });
});

describe('fillMaterialsFromSuggestions', () => {
  const suggestions = [
    { code: 'VT_A', name: 'Vật tư A', unit: 'Cái', recoverable: 70, lotCode: 'LO01' },
    { code: 'VT_B', name: 'Vật tư B', unit: 'Cái', recoverable: 20 },
  ];

  it('điền vào dòng TRỐNG đầu tiên, tự động điền số lượng còn thu hồi được', () => {
    const result = fillMaterialsFromSuggestions(
      [{ quantity: 1 }],
      suggestions,
    );

    expect(result).not.toBeNull();
    expect(result![0]).toMatchObject({
      materialCode: 'VT_A',
      materialName: 'Vật tư A',
      unit: 'Cái',
      quantity: 70,
      lotCode: 'LO01',
    });
  });

  it('KHÔNG ghi đè dòng đã nhập — điền vào dòng trống kế tiếp', () => {
    const result = fillMaterialsFromSuggestions(
      [{ materialCode: 'VT_X', quantity: 5 }, { quantity: 1 }],
      suggestions,
    );

    expect(result![0].materialCode).toBe('VT_X');
    expect(result![1].materialCode).toBe('VT_A');
  });

  it('trả về null khi đã đủ dòng (không có dòng trống)', () => {
    const result = fillMaterialsFromSuggestions(
      [{ materialCode: 'VT_A', quantity: 5 }],
      suggestions,
    );

    expect(result).toBeNull();
  });

  it('trả về null khi không có gợi ý nào', () => {
    const result = fillMaterialsFromSuggestions([{ quantity: 1 }], []);

    expect(result).toBeNull();
  });

  it('ưu tiên vật tư chưa có trong phiếu để tránh trùng', () => {
    const result = fillMaterialsFromSuggestions(
      [{ materialCode: 'VT_A', quantity: 5 }, { quantity: 1 }],
      suggestions,
    );

    expect(result![1].materialCode).toBe('VT_B');
  });
});
