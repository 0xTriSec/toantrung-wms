import { describe, expect, it } from 'vitest';
import { assignConfirmedLot } from './lotAssignment';

describe('Mã lô khi xác nhận', () => {
  it('giữ mã lô do kế toán kho nhập, giữ mã nguồn và không sửa dữ liệu nhập', () => {
    const lines = [
      { materialCode: 'A', lotCode: 'LO-A', supplierLotCode: 'NCC-01' },
      { materialCode: 'B', lotCode: 'LO-B' },
    ];
    const result = assignConfirmedLot(lines);
    expect(result.lotCode).toBe('LO-A');
    expect(result.materials[0].lotCode).toBe('LO-A');
    expect(new Set(result.materials.map((line) => line.lotCode)).size).toBe(2);
    expect(result.materials[0].supplierLotCode).toBe('NCC-01');
    expect(lines[0].lotCode).toBe('LO-A');
  });

  it('chặn xác nhận khi còn dòng chưa có mã lô', () => {
    expect(() => assignConfirmedLot([{ materialCode: 'A' }])).toThrow(/mã lô/i);
  });
});
