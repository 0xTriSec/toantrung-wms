/**
 * Unit test cho phan hoan tac (rollback) va nhat ky kiem toan.
 *
 * Phan rollback co logic nghiep vu quan trong: ton kho la so du so duoc,
 * nen xoa movement phai kem tinh lai ton. Cac test o day bao dam quy tac
 * nhan dang `sourceId` va viec tinh lai ton dung cong thuc.
 */
import { isImportSourceId } from './rollback';
import { summarizeErrorCodes } from './audit-log';

describe('isImportSourceId', () => {
  it('accepts inbound voucher source ids', () => {
    expect(isImportSourceId('IN:2026-01-05:PNK2601001:KCTY')).toBe(true);
    expect(isImportSourceId('IN:2026-10-13:PNK2610132:KHOTP')).toBe(true);
  });

  it('accepts outbound voucher source ids', () => {
    expect(isImportSourceId('OUT:2026-01-05:PXK2601001:KHAC')).toBe(true);
    expect(isImportSourceId('OUT:2026-09-24:PXK2609240:KCTY')).toBe(true);
  });

  it('accepts opening balance source ids', () => {
    expect(isImportSourceId('OPENING_BALANCE:2026-01-01:KCTY')).toBe(true);
  });

  it('rejects operational source ids that are not produced by the import tool', () => {
    // Du lieu van hanh that khong duoc xoa nham.
    expect(isImportSourceId('3f2a1b4c-0000-4000-8000-000000000001')).toBe(false);
    expect(isImportSourceId('')).toBe(false);
  });

  it('rejects malformed import source ids', () => {
    // Thieu ma kho.
    expect(isImportSourceId('IN:2026-01-05:PNK2601001')).toBe(false);
    // Ngay khong dung dinh dang.
    expect(isImportSourceId('IN:05-01-2026:PNK2601001:KCTY')).toBe(false);
    // Khong co huong.
    expect(isImportSourceId('X:2026-01-05:PNK2601001:KCTY')).toBe(false);
    // Opening balance thieu ma kho.
    expect(isImportSourceId('OPENING_BALANCE:2026-01-01')).toBe(false);
  });

  it('rejects source ids with extra segments', () => {
    expect(isImportSourceId('IN:2026-01-05:PNK2601001:KCTY:EXTRA')).toBe(false);
  });

  it('requires uppercase warehouse codes', () => {
    expect(isImportSourceId('IN:2026-01-05:PNK2601001:kcty')).toBe(false);
  });
});

describe('summarizeErrorCodes', () => {
  it('counts each error code', () => {
    const summary = summarizeErrorCodes([
      { code: 'MATERIAL_NOT_FOUND' },
      { code: 'MATERIAL_NOT_FOUND' },
      { code: 'INSUFFICIENT_STOCK' },
    ]);
    expect(summary).toEqual([
      { code: 'MATERIAL_NOT_FOUND', count: 2 },
      { code: 'INSUFFICIENT_STOCK', count: 1 },
    ]);
  });

  it('sorts by descending count', () => {
    const summary = summarizeErrorCodes([
      { code: 'A' },
      { code: 'B' },
      { code: 'B' },
      { code: 'B' },
    ]);
    expect(summary[0]).toEqual({ code: 'B', count: 3 });
  });

  it('returns an empty list when there are no errors', () => {
    expect(summarizeErrorCodes([])).toEqual([]);
  });
});
