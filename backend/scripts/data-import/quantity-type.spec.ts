/**
 * H1 (BA 2026-12-07) — IMPORT DU LIEU LICH SU: dong co so luong thap phan o
 * vat tu `INTEGER`.
 *
 * YEU CAU CUA BA:
 *   - Dong co so le o vat tu INTEGER -> BAO LOI DONG (ma vat tu + so dong),
 *     KHONG lam hong ca file (cac dong hop le khac van duoc ghi so).
 *   - Cờ `ENFORCE_QUANTITY_TYPE` TẮT -> khong doi hanh vi (khong loai dong).
 *
 * Vì sao loại ở tầng KẾ HOẠCH:
 *   Mỗi voucher là MỘT transaction riêng khi ghi sổ. Nếu để tầng ghi sổ ném
 *   lỗi thì cả voucher bị rollback — mất luôn các dòng hợp lệ khác trong
 *   cùng phiếu. Loại ở tầng kế hoạch giữ đúng nguyên tắc "lỗi ở dòng, không
 *   ở cả phiếu".
 */
import { checkFractionalQuantity } from './mapping';
import type { NormalizedVoucher } from './excel-reader';
import { buildImportPlan } from './plan-builder';

describe('checkFractionalQuantity (H1)', () => {
  it('cho qua số nguyên ở vật tư INTEGER', () => {
    expect(checkFractionalQuantity('5', 'INTEGER')).toBeNull();
    expect(checkFractionalQuantity('5.000', 'INTEGER')).toBeNull();
    expect(checkFractionalQuantity('0', 'INTEGER')).toBeNull();
  });

  it('cho qua số thập phân ở vật tư DECIMAL', () => {
    expect(checkFractionalQuantity('5.5', 'DECIMAL')).toBeNull();
    expect(checkFractionalQuantity('0.001', 'DECIMAL')).toBeNull();
  });

  it('báo lỗi khi số lượng có phần lẻ ở vật tư INTEGER', () => {
    const note = checkFractionalQuantity('5.5', 'INTEGER');
    expect(note).toContain('5.5');
    expect(note).toContain('nguyen duong');
  });

  it('mã vật tư chưa có trong map -> coi như INTEGER (mặc định an toàn)', () => {
    expect(checkFractionalQuantity('5.5', undefined)).toContain('5.5');
    expect(checkFractionalQuantity('5', undefined)).toBeNull();
  });
});

describe('buildImportPlan — loại dòng thập phân trên vật tư INTEGER', () => {
  const voucher = (): NormalizedVoucher => ({
    direction: 'IN',
    sheet: 'NHAP',
    docDate: '2026-01-05',
    docNumber: 'PN001',
    lines: [
      {
        materialCode: 'VT_INT',
        materialName: 'Vật tư nguyên dương',
        warehouseCode: 'KCTY',
        quantity: '5.5',
        unit: 'cai',
        excelRow: 2,
      },
      {
        materialCode: 'VT_OK',
        materialName: 'Vật tư hợp lệ',
        warehouseCode: 'KCTY',
        quantity: '10',
        unit: 'cai',
        excelRow: 3,
      },
    ],
  });

  const baseInput = () => ({
    inbound: [voucher()],
    outbound: [],
    stocktake: [],
    mapping: {
      bySourceCode: new Map<string, string>(),
      rows: new Map(),
      filled: 0,
      empty: 0,
    },
    catalogCodes: new Set(['VT_INT', 'VT_OK']),
    cutoff: '2026-12-31',
    openingWarehouseCode: 'KCTY',
    includeOpeningBalance: false,
  });

  it('loại RIÊNG dòng thập phân, các dòng hợp lệ khác vẫn được ghi', () => {
    const plan = buildImportPlan({
      ...baseInput(),
      quantityTypeByCode: new Map([
        ['VT_INT', 'INTEGER'],
        ['VT_OK', 'INTEGER'],
      ]),
    });

    // Dòng lỗi bị loại, có ghi rõ trong `rejected`.
    const fractional = plan.rejected.filter(
      (r) => r.status === 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL',
    );
    expect(fractional).toHaveLength(1);
    expect(fractional[0].materialCode).toBe('VT_INT');
    expect(fractional[0].quantity).toBe('5.5');
    expect(fractional[0].note).toContain('5.5');
    expect(fractional[0].sourceLineKey).toContain('2');

    // Dòng hợp lệ vẫn nằm trong kế hoạch ghi sổ.
    expect(plan.stats.plannedLines).toBe(1);
    expect(plan.vouchers).toHaveLength(1);
    expect(plan.vouchers[0].lines.map((l) => l.materialCode)).toEqual(['VT_OK']);
  });

  it('vật tư DECIMAL thì dòng thập phân vẫn được ghi', () => {
    const plan = buildImportPlan({
      ...baseInput(),
      quantityTypeByCode: new Map([
        ['VT_INT', 'DECIMAL'],
        ['VT_OK', 'INTEGER'],
      ]),
    });
    expect(
      plan.rejected.filter(
        (r) => r.status === 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL',
      ),
    ).toHaveLength(0);
    expect(plan.stats.plannedLines).toBe(2);
  });

  it('không có map quantity_type -> hành vi KHÔNG đổi (không loại dòng nào)', () => {
    const plan = buildImportPlan(baseInput());
    expect(
      plan.rejected.filter(
        (r) => r.status === 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL',
      ),
    ).toHaveLength(0);
    expect(plan.stats.plannedLines).toBe(2);
  });
});
