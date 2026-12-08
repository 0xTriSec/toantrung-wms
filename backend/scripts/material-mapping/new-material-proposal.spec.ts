import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import {
  buildNewMaterialProposals,
  writeAliasCsv,
  writeCsvBom,
  writeProposalXlsx,
  NEW_MATERIAL_COLUMNS,
  type NewMaterialProposal,
} from './new-material-proposal';

const baseProposal = (over: Partial<NewMaterialProposal> = {}): NewMaterialProposal => ({
  priority: 2,
  proposedCode: 'ABC',
  name: 'Vật tư ABC',
  unit: 'CAI',
  suggestedGroup: '',
  sourceCodes: ['ABC'],
  sourceRowCount: 1,
  closingStock: 0,
  actualCount: 0,
  inThreshold180: false,
  inDecimal20: false,
  reason: '',
  ...over,
});

describe('buildNewMaterialProposals', () => {
  it('gom dong cung ma thanh 1 de xuat ma moi', () => {
    const result = buildNewMaterialProposals([
      baseProposal({ proposedCode: 'ABC', sourceCodes: ['ABC'] }),
      baseProposal({ proposedCode: 'abc', sourceCodes: ['ABC-1'], sourceRowCount: 1 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].sourceCodes).toEqual(['ABC', 'ABC-1']);
    expect(result[0].sourceRowCount).toBe(2);
  });

  it('nhom 1 uu tien hon nhom 2 khi gom cung ma', () => {
    const result = buildNewMaterialProposals([
      baseProposal({ proposedCode: 'ABC', priority: 2 }),
      baseProposal({ proposedCode: 'ABC', priority: 1, closingStock: 10 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].priority).toBe(1);
    expect(result[0].closingStock).toBe(10);
  });

  it('cộng dồn tồn cuối và cờ ngưỡng khi gom', () => {
    const result = buildNewMaterialProposals([
      baseProposal({ proposedCode: 'ABC', closingStock: 5 }),
      baseProposal({ proposedCode: 'ABC', closingStock: 3, inThreshold180: true }),
    ]);
    expect(result[0].closingStock).toBe(8);
    expect(result[0].inThreshold180).toBe(true);
  });

  it('sắp xếp nhom 1 trước nhom 2', () => {
    const result = buildNewMaterialProposals([
      baseProposal({ proposedCode: 'ZZZ', priority: 2 }),
      baseProposal({ proposedCode: 'AAA', priority: 1 }),
    ]);
    expect(result[0].proposedCode).toBe('AAA');
    expect(result[1].proposedCode).toBe('ZZZ');
  });
});

describe('writeCsvBom', () => {
  it('ghi BOM UTF-8 dau file (Excel mo dung dau tieng Viet)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mm-bom-'));
    const path = join(dir, 'out.csv');
    writeCsvBom(path, ['a', 'b'], [['x', 'y']]);
    const raw = readFileSync(path);
    expect(raw[0]).toBe(0xef);
    expect(raw[1]).toBe(0xbb);
    expect(raw[2]).toBe(0xbf);
    expect(raw.toString('utf8')).toContain('a,b');
  });

  it('escape dau phayy, dau nhay va xuong dong', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mm-bom-'));
    const path = join(dir, 'out.csv');
    writeCsvBom(path, ['a'], [['x,y'], ['he "vay"'], ['dong\nmoi']]);
    const text = readFileSync(path, 'utf8');
    expect(text).toContain('"x,y"');
    expect(text).toContain('"he ""vay"""');
  });
});

describe('writeProposalXlsx', () => {
  it('tao file xlsx co auto-filter, freeze va sheet huong dan', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mm-xlsx-'));
    const path = join(dir, 'de-xuat.xlsx');
    const rows = [
      ['1', 'ABC', 'Vật tư ABC', 'CAI', '', 'ABC', '1', '0', '0', 'khong', 'khong', 'ly do', ''],
      ['2', 'DEF', 'Vật tư DEF', 'CAI', '', 'DEF', '1', '0', '0', 'khong', 'khong', 'ly do', ''],
    ];
    writeProposalXlsx(path, 'De xuat ma moi', NEW_MATERIAL_COLUMNS, rows);

    expect(existsSync(path)).toBe(true);
    const wb = XLSX.readFile(path);
    expect(wb.SheetNames).toContain('De xuat ma moi');
    expect(wb.SheetNames).toContain('Huong dan');

    const sheet = wb.Sheets['De xuat ma moi'];
    expect(sheet['!autofilter']).toBeDefined();
    expect((sheet['!autofilter'] as { ref: string }).ref).toBe('A1:M3');
    // Cot trang_thai phai rong cho BA dien.
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
    expect(data[0]).toEqual(NEW_MATERIAL_COLUMNS);
    expect(data[1][12]).toBe('');
  });
});

describe('writeAliasCsv', () => {
  it('ghi ten danh muc chuan + ten so lam bie danh', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mm-alias-'));
    const path = join(dir, 'alias.csv');
    writeAliasCsv(path, [
      {
        catalogCode: 'A35',
        catalogName: 'Colorlight A35',
        aliasName: 'Bộ xử lý Colorlight A35',
        ledgerCode: 'N_A35',
        kind: 'khac_san_pham',
      },
    ]);
    const text = readFileSync(path, 'utf8');
    expect(text).toContain('ma_vat_tu_chuan');
    expect(text).toContain('A35');
    expect(text).toContain('Colorlight A35');
    expect(text).toContain('Bộ xử lý Colorlight A35');
  });
});
