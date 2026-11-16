import type { NormalizedVoucher, StocktakeRow } from './excel-reader';
import type { PlannedLine, PlannedVoucher, RejectedLine } from './plan-builder';
import { join } from 'node:path';
import {
  buildSourceId,
  buildSourceLineKey,
  normalizeDate,
  normalizeMaterialCode,
  normalizeQuantity,
  normalizeText,
  readCatalog,
  readLedger,
  readStocktake,
  resolveSourceFiles,
  verifyChecksums,
} from './excel-reader';
import {
  HELD_CODES,
  readMappingTable,
  resolveMaterial,
} from './mapping';
import {
  DEFAULT_CUTOFF,
  OPENING_BALANCE_DATE,
  buildImportPlan,
  planOpeningBalance,
  resolveWarehouseType,
} from './plan-builder';
import { planPartnersProjects } from './partners-projects';
import { readCcdc, summarizeCcdc } from './ccdc';

const DATA_DIR = join(__dirname, '..', '..', '..', 'database', 'import-data', '2026-09-24');
const MAPPING_PRIORITY = join(__dirname, '..', '..', '..', 'qa', 'data', 'mapping-priority-stocktake.csv');

describe('normalizeText', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeText('  A  B  ')).toBe('A B');
    expect(normalizeText('A  B')).toBe('A B');
  });

  it('returns empty string for null and undefined', () => {
    expect(normalizeText(null)).toBe('');
    expect(normalizeText(undefined)).toBe('');
  });

  it('normalizes Vietnamese to NFC', () => {
    expect(normalizeText('BẢNG KÊ')).toBe('BẢNG KÊ');
  });
});

describe('normalizeMaterialCode', () => {
  it('trims and uppercases', () => {
    expect(normalizeMaterialCode('  a100  ')).toBe('A100');
  });

  it('removes trailing spaces that the source data carries', () => {
    expect(normalizeMaterialCode('A35 ')).toBe('A35');
  });

  it('returns empty string for blank input', () => {
    expect(normalizeMaterialCode('   ')).toBe('');
    expect(normalizeMaterialCode(null)).toBe('');
  });
});

describe('normalizeQuantity', () => {
  it('formats numbers with three decimals', () => {
    expect(normalizeQuantity(10)).toBe('10.000');
    expect(normalizeQuantity(221.5)).toBe('221.500');
  });

  it('accepts comma decimal separator', () => {
    expect(normalizeQuantity('1,5')).toBe('1.500');
  });

  it('returns zero for blank or invalid input', () => {
    expect(normalizeQuantity('')).toBe('0.000');
    expect(normalizeQuantity(null)).toBe('0.000');
    expect(normalizeQuantity('abc')).toBe('0.000');
  });

  it('keeps three fractional digits', () => {
    expect(normalizeQuantity(0.125)).toBe('0.125');
  });
});

describe('normalizeDate', () => {
  it('reads ISO datetime strings', () => {
    expect(normalizeDate('2026-02-06 00:00:00')).toBe('2026-02-06');
  });

  it('reads ISO date strings', () => {
    expect(normalizeDate('2026-02-06')).toBe('2026-02-06');
  });

  it('reads day/month/year', () => {
    expect(normalizeDate('06/02/2026')).toBe('2026-02-06');
  });

  it('returns empty string for unparsable input', () => {
    expect(normalizeDate('abc')).toBe('');
    expect(normalizeDate(null)).toBe('');
  });
});

describe('buildSourceId', () => {
  it('follows decision C1 with the warehouse code added', () => {
    expect(buildSourceId('IN', '2026-01-15', 'MH00123', 'KCTY')).toBe('IN:2026-01-15:MH00123:KCTY');
    expect(buildSourceId('OUT', '2026-01-15', 'BH00123', 'KHAC')).toBe('OUT:2026-01-15:BH00123:KHAC');
  });

  it('separates the same document number on different days', () => {
    expect(buildSourceId('IN', '2026-01-15', 'X', 'KCTY')).not.toBe(buildSourceId('IN', '2026-01-16', 'X', 'KCTY'));
  });

  it('separates the same document on different warehouses', () => {
    // 127 phieu xuat co phat sinh o nhieu kho trong cung mot phieu.
    expect(buildSourceId('OUT', '2026-01-05', 'PXK2601001', 'KHAC'))
      .not.toBe(buildSourceId('OUT', '2026-01-05', 'PXK2601001', 'KCTY'));
  });

  it('uppercases the warehouse code', () => {
    expect(buildSourceId('IN', '2026-01-15', 'MH1', 'kcty')).toBe('IN:2026-01-15:MH1:KCTY');
  });
});

describe('buildSourceLineKey', () => {
  it('follows decision C4: {sheet}:{excel_row}', () => {
    expect(buildSourceLineKey('Sheet1', 42)).toBe('Sheet1:42');
  });

  it('is unique per Excel row', () => {
    expect(buildSourceLineKey('Sheet1', 42)).not.toBe(buildSourceLineKey('Sheet1', 43));
  });
});

describe('verifyChecksums', () => {
  it('reports every source file as matching', async () => {
    const report = await verifyChecksums(DATA_DIR);
    expect(report.ok).toBe(true);
    expect(report.mismatched).toHaveLength(0);
    expect(report.missing).toHaveLength(0);
    expect(report.checked).toBe(5);
  });
});

describe('resolveSourceFiles', () => {
  it('finds all five source files regardless of exact file name', () => {
    const files = resolveSourceFiles(DATA_DIR);
    expect(files.inbound).toMatch(/NHẬP/);
    expect(files.outbound).toMatch(/XUẤT/);
    expect(files.stocktake).toMatch(/KIỂM KHO/);
    expect(files.catalog).toMatch(/DANH MỤC/);
    expect(files.ccdc).toMatch(/CCDC/);
  });
});

describe('readLedger', () => {
  it('reads the inbound ledger and groups lines into vouchers', () => {
    const result = readLedger(join(DATA_DIR, resolveSourceFiles(DATA_DIR).inbound), 'IN');
    expect(result.vouchers.length).toBeGreaterThan(0);
    // Every voucher has at least one line and every line has a positive quantity.
    for (const voucher of result.vouchers) {
      expect(voucher.lines.length).toBeGreaterThan(0);
      expect(voucher.docDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const line of voucher.lines) {
        expect(Number(line.quantity)).toBeGreaterThan(0);
      }
    }
  });

  it('keeps each Excel row in exactly one voucher', () => {
    const result = readLedger(join(DATA_DIR, resolveSourceFiles(DATA_DIR).outbound), 'OUT');
    const rows = result.vouchers.flatMap((voucher: NormalizedVoucher) => voucher.lines.map((l) => l.excelRow));
    expect(new Set(rows).size).toBe(rows.length);
  });

  it('never produces a negative quantity', () => {
    const result = readLedger(join(DATA_DIR, resolveSourceFiles(DATA_DIR).inbound), 'IN');
    for (const voucher of result.vouchers) {
      for (const line of voucher.lines) {
        expect(Number(line.quantity)).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('readCatalog', () => {
  it('reads 287 material codes', () => {
    const catalog = readCatalog(join(DATA_DIR, resolveSourceFiles(DATA_DIR).catalog));
    expect(catalog.size).toBe(287);
  });

  it('stores a name for every code', () => {
    const catalog = readCatalog(join(DATA_DIR, resolveSourceFiles(DATA_DIR).catalog));
    for (const [, entry] of catalog) {
      expect(entry.name.length).toBeGreaterThan(0);
    }
  });
});

describe('readStocktake', () => {
  it('reads the KCTY and THUHOI sheets but not the proposal sheet', () => {
    const rows = readStocktake(join(DATA_DIR, resolveSourceFiles(DATA_DIR).stocktake));
    expect(rows.length).toBeGreaterThan(0);
    const warehouses = new Set(rows.map((row: StocktakeRow) => row.warehouseCode));
    expect(warehouses.has('KCTY')).toBe(true);
    expect(warehouses.has('THUHOI')).toBe(true);
    expect(warehouses.has('ĐỀ XUẤT')).toBe(false);
  });

  it('assigns THUHOI rows to the recovered warehouse, not the copied KCTY header', () => {
    const rows = readStocktake(join(DATA_DIR, resolveSourceFiles(DATA_DIR).stocktake));
    const thuhoi = rows.filter((row: StocktakeRow) => row.warehouseCode === 'THUHOI');
    expect(thuhoi.length).toBeGreaterThan(0);
  });
});

describe('readCcdc (baseline dot 2, Q5)', () => {
  it('reads 49 distinct CCDC codes from Kho cty + Kho thu hoi, skipping DE XUAT', () => {
    const rows = readCcdc(join(DATA_DIR, resolveSourceFiles(DATA_DIR).ccdc));
    expect(rows.length).toBe(49);
    expect(new Set(rows.map((row) => row.materialCode)).size).toBe(49);
    expect(rows.some((row) => row.sheet === 'ĐỀ XUẤT')).toBe(false);
  });

  it('maps sheets to warehouses KCTY/THUHOI', () => {
    const rows = readCcdc(join(DATA_DIR, resolveSourceFiles(DATA_DIR).ccdc));
    const byCode = new Map(rows.map((row) => [row.materialCode, row.warehouseCode]));
    expect(byCode.get('THANHTRUNG')).toBe('KCTY');
    expect(byCode.get('R_Q2HI_DEMO')).toBe('THUHOI');
  });

  it('summarizes overlap with stocktake for the separate CCDC count', () => {
    const rows = readCcdc(join(DATA_DIR, resolveSourceFiles(DATA_DIR).ccdc));
    const stocktake = readStocktake(join(DATA_DIR, resolveSourceFiles(DATA_DIR).stocktake));
    const summary = summarizeCcdc(
      rows,
      new Set(readCatalog(join(DATA_DIR, resolveSourceFiles(DATA_DIR).catalog)).keys()),
      new Set(stocktake.map((row) => row.materialCode)),
      new Set(['THANHTRUNG', 'ZZZ_KHONG_CO']),
    );
    expect(summary.distinctCodes).toBe(49);
    expect(summary.inStocktake + summary.missingInStocktake.length).toBe(49);
    expect(summary.overlapStocktake).toContain('SAT20X20X1');
    expect(summary.missingInStocktake).toContain('THANHTRUNG');
  });
});

describe('readMappingTable', () => {
  it('reads the priority mapping worksheet with 156 rows', () => {
    const mapping = readMappingTable(MAPPING_PRIORITY);
    expect(mapping.rows.size).toBe(156);
  });

  it('counts filled and empty rows', () => {
    const mapping = readMappingTable(MAPPING_PRIORITY);
    expect(mapping.filled + mapping.empty).toBe(156);
  });
});

describe('resolveMaterial', () => {
  const catalogCodes = new Set(['A100', 'A200', 'A35']);
  const emptyMapping = {
    bySourceCode: new Map<string, string>(),
    rows: new Map(),
    filled: 0,
    empty: 0,
  };

  it('keeps a code that is already in the catalog', () => {
    const result = resolveMaterial({ materialCode: 'A100', warehouseCode: 'KCTY' }, emptyMapping, catalogCodes);
    expect(result.targetCode).toBe('A100');
    expect(result.status).toBe('NORMALIZED');
  });

  it('reports a missing code', () => {
    const result = resolveMaterial({ materialCode: '', warehouseCode: 'KCTY' }, emptyMapping, catalogCodes);
    expect(result.status).toBe('MISSING_MATERIAL_CODE');
    expect(result.targetCode).toBe('');
  });

  it('holds N_G612C_1 pending confirmation, per decision E3', () => {
    const result = resolveMaterial({ materialCode: 'N_G612C_1', warehouseCode: 'KCTY' }, emptyMapping, catalogCodes);
    expect(result.status).toBe('HELD_PENDING_CONFIRMATION');
    expect(result.targetCode).toBe('');
    expect(HELD_CODES.has('N_G612C_1')).toBe(true);
  });

  it('rejects a contract-like code', () => {
    const result = resolveMaterial({ materialCode: '20712/2025/HĐCCTB', warehouseCode: 'KHOTP' }, emptyMapping, catalogCodes);
    expect(result.status).toBe('CONTRACT_LIKE_CODE');
    expect(result.targetCode).toBe('');
  });

  it('strips the legacy N_ prefix and suffix', () => {
    const result = resolveMaterial({ materialCode: 'N_A35_1', warehouseCode: 'KCTY' }, emptyMapping, catalogCodes);
    expect(result.targetCode).toBe('A35');
    expect(result.status).toBe('LEGACY_PREFIX');
  });

  it('uses the BA mapping when the code is not in the catalog', () => {
    const mapping = {
      bySourceCode: new Map([['XYZ9', 'A100']]),
      rows: new Map(),
      filled: 1,
      empty: 0,
    };
    const result = resolveMaterial({ materialCode: 'XYZ9', warehouseCode: 'KCTY' }, mapping, catalogCodes);
    expect(result.targetCode).toBe('A100');
  });

  it('reports an unmatched code', () => {
    const result = resolveMaterial({ materialCode: 'ZZZZ999', warehouseCode: 'KCTY' }, emptyMapping, catalogCodes);
    expect(result.status).toBe('UNMATCHED');
    expect(result.targetCode).toBe('');
  });
});

describe('planOpeningBalance', () => {
  const stocktake = [
    { excelRow: 9, warehouseCode: 'KCTY', materialCode: 'A1', materialName: 'x', unit: 'Cai', opening: '10.000', inbound: '0.000', outbound: '0.000', closing: '10.000' },
    { excelRow: 10, warehouseCode: 'KCTY', materialCode: 'A2', materialName: 'y', unit: 'Cai', opening: '0.000', inbound: '5.000', outbound: '0.000', closing: '5.000' },
    { excelRow: 11, warehouseCode: 'THUHOI', materialCode: 'A3', materialName: 'z', unit: 'Cai', opening: '7.000', inbound: '0.000', outbound: '0.000', closing: '7.000' },
    { excelRow: 12, warehouseCode: 'KCTY', materialCode: 'A4', materialName: 'w', unit: 'Cai', opening: '-3.000', inbound: '0.000', outbound: '0.000', closing: '-3.000' },
  ];
  const catalogAll = new Set(['A1', 'A2', 'A3', 'A4']);
  const emptyMappingAll = {
    bySourceCode: new Map<string, string>(),
    rows: new Map(),
    filled: 0,
    empty: 0,
  };

  it('uses the opening balance date from decision A3', () => {
    const plan = planOpeningBalance(stocktake, 'KCTY', emptyMappingAll, catalogAll);
    expect(plan?.docDate).toBe(OPENING_BALANCE_DATE);
    expect(plan?.sourceId).toBe(`OPENING_BALANCE:${OPENING_BALANCE_DATE}:KCTY`);
  });

  it('only includes rows with a non-zero opening', () => {
    const plan = planOpeningBalance(stocktake, 'KCTY', emptyMappingAll, catalogAll);
    expect(plan?.lines).toHaveLength(1);
    expect(plan?.lines[0].materialCode).toBe('A1');
  });

  it('skips negative opening balances', () => {
    const plan = planOpeningBalance(stocktake, 'KCTY', emptyMappingAll, catalogAll);
    expect(plan?.lines.some((line: PlannedLine) => line.materialCode === 'A4')).toBe(false);
  });

  it('only includes the requested warehouse', () => {
    const plan = planOpeningBalance(stocktake, 'KCTY', emptyMappingAll, catalogAll);
    expect(plan?.lines.some((line: PlannedLine) => line.materialCode === 'A3')).toBe(false);
  });

  it('returns null when there is nothing to write', () => {
    expect(planOpeningBalance([], 'KCTY')).toBeNull();
  });

  // P1.2: ma ton dau trong bao cao kiem kho la ma bang ke goc (N_A35, R_X_1).
  // Khong phan giai ma thi se ghi vao DB mot ma vat tu khong ton tai
  // -> MATERIAL_NOT_FOUND khi ghi so.
  describe('P1.2 phan giai ma vat tu', () => {
    const legacyRows: StocktakeRow[] = [
      { excelRow: 20, warehouseCode: 'KCTY', materialCode: 'N_A35', materialName: 'A35', unit: 'Cai', opening: '8.000', inbound: '0.000', outbound: '0.000', closing: '8.000' },
      { excelRow: 21, warehouseCode: 'KCTY', materialCode: 'A60', materialName: 'A60', unit: 'Cai', opening: '34.000', inbound: '0.000', outbound: '0.000', closing: '34.000' },
      { excelRow: 22, warehouseCode: 'KCTY', materialCode: 'N_ZZZ999', materialName: 'Khong ton tai', unit: 'Cai', opening: '5.000', inbound: '0.000', outbound: '0.000', closing: '5.000' },
    ];

    const catalogCodes = new Set(['A35', 'A60']);
    const emptyMapping = {
      bySourceCode: new Map<string, string>(),
      rows: new Map(),
      filled: 0,
      empty: 0,
    };

    it('ghi ma he thong thay cho ma bang ke goc', () => {
      const plan = planOpeningBalance(legacyRows, 'KCTY', emptyMapping, catalogCodes);
      const codes = plan?.lines.map((line: PlannedLine) => line.materialCode) ?? [];
      expect(codes).toContain('A35');
      expect(codes).not.toContain('N_A35');
    });

    it('bo dong khong phan giai duoc ma', () => {
      const plan = planOpeningBalance(legacyRows, 'KCTY', emptyMapping, catalogCodes);
      const codes = plan?.lines.map((line: PlannedLine) => line.materialCode) ?? [];
      expect(codes).not.toContain('N_ZZZ999');
    });

    it('ghi nhan dong bi loai de bao cao khong bi im lang', () => {
      const rejected: RejectedLine[] = [];
      const plan = planOpeningBalance(legacyRows, 'KCTY', emptyMapping, catalogCodes, rejected);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].materialCode).toBe('N_ZZZ999');
      expect(rejected[0].status).toBe('UNMATCHED');
      expect(plan?.lines).toHaveLength(2);
    });

    it('dung ma khi ba do duoc BA anh xa', () => {
      const mapping = {
        bySourceCode: new Map<string, string>([['N_A35', 'A35X']]),
        rows: new Map(),
        filled: 1,
        empty: 0,
      };
      const plan = planOpeningBalance(legacyRows, 'KCTY', mapping, catalogCodes);
      const codes = plan?.lines.map((line: PlannedLine) => line.materialCode) ?? [];
      expect(codes).toContain('A35X');
    });
  });
});

describe('buildImportPlan', () => {
  const inbound = [{
    direction: 'IN' as const,
    docDate: '2026-01-15',
    docNumber: 'MH1',
    sheet: 'Sheet1',
    lines: [{ excelRow: 10, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x', quantity: '5.000', unit: 'Cai' }],
  }];
  const outbound = [{
    direction: 'OUT' as const,
    docDate: '2026-01-20',
    docNumber: 'BH1',
    sheet: 'Sheet1',
    lines: [{ excelRow: 20, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x', quantity: '2.000', unit: 'Cai' }],
  }];
  const mapping = {
    bySourceCode: new Map<string, string>(),
    rows: new Map(),
    filled: 0,
    empty: 0,
  };

  const build = (overrides: Partial<Parameters<typeof buildImportPlan>[0]> = {}) =>
    buildImportPlan({
      inbound,
      outbound,
      stocktake: [],
      mapping,
      catalogCodes: new Set(['A100']),
      cutoff: DEFAULT_CUTOFF,
      openingWarehouseCode: 'KCTY',
      includeOpeningBalance: false,
      ...overrides,
    });

  it('plans one voucher per document', () => {
    const plan = build();
    expect(plan.stats.plannedVouchers).toBe(2);
    expect(plan.stats.plannedLines).toBe(2);
  });

  it('uses the C1 source id format', () => {
    const plan = build();
    expect(plan.vouchers.map((v: PlannedVoucher) => v.sourceId)).toContain('IN:2026-01-15:MH1:KCTY');
    expect(plan.vouchers.map((v: PlannedVoucher) => v.sourceId)).toContain('OUT:2026-01-20:BH1:KCTY');
  });

  it('uses the C4 source line key format', () => {
    const plan = build();
    expect(plan.vouchers[0].lines[0].sourceLineKey).toBe('Sheet1:10');
  });

  it('excludes transactions after the cutoff', () => {
    const plan = build({ cutoff: '2026-01-16' });
    expect(plan.afterCutoffLines).toBe(1);
    expect(plan.stats.plannedLines).toBe(1);
  });

  it('rejects a line whose material cannot be resolved', () => {
    const plan = build({
      inbound: [{
        ...inbound[0],
        lines: [{ ...inbound[0].lines[0], materialCode: 'ZZZ' }],
      }],
    });
    expect(plan.stats.rejectedLines).toBe(1);
    expect(plan.rejected[0].status).toBe('UNMATCHED');
  });

  it('drops a voucher when every line is rejected', () => {
    const plan = build({
      inbound: [{
        ...inbound[0],
        lines: [{ ...inbound[0].lines[0], materialCode: 'ZZZ' }],
      }],
    });
    expect(plan.skippedVouchers).toBe(1);
  });

  it('puts the opening balance first when enabled', () => {
    const plan = build({
      includeOpeningBalance: true,
      stocktake: [{
        excelRow: 9, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x',
        unit: 'Cai', opening: '10.000', inbound: '0.000', outbound: '0.000', closing: '10.000',
      }],
    });
    expect(plan.vouchers[0].sourceType).toBe('OPENING_BALANCE');
  });

  it('keeps read, planned and rejected lines consistent', () => {
    const plan = build();
    expect(plan.stats.plannedLines + plan.stats.rejectedLines + plan.afterCutoffLines)
      .toBe(plan.stats.readLines);
  });

  it('Q8: mac dinh chay that cutoff 2026-10-31', () => {
    expect(DEFAULT_CUTOFF).toBe('2026-10-31');
  });

  it('Q4: KCTY/KHOTP/KHAC/KHOBH la kho vat tu, THUHOI la kho thu hoi', () => {
    for (const code of ['KCTY', 'KHOTP', 'KHAC', 'KHOBH']) {
      expect(resolveWarehouseType(code)).toBe('NORMAL');
    }
    expect(resolveWarehouseType('THUHOI')).toBe('RETURNS');
  });
});

describe('planPartnersProjects', () => {
  const voucher = (lines: NormalizedVoucher['lines'][number][]): NormalizedVoucher => ({
    direction: 'IN' as const,
    docDate: '2026-01-15',
    docNumber: 'MH1',
    sheet: 'Sheet1',
    lines,
  });

  it('gom NCC theo Ma KH va cong trinh theo SPCT/HD', () => {
    const plan = planPartnersProjects(
      [voucher([{
        excelRow: 10, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x',
        quantity: '5.000', unit: 'Cai',
        partnerCode: 'M00122', projectCode: 'BGSC 01.01.2026', contractCode: 'BGSC 01.01.2026',
      }])],
      [voucher([{
        excelRow: 20, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x',
        quantity: '2.000', unit: 'Cai',
        partnerCode: 'm00122', projectCode: '', contractCode: '22512/2025/HDCCTB',
      }])],
    );
    expect(plan.stats.supplierCodes).toBe(1);
    expect(plan.suppliers[0].code).toBe('M00122');
    expect(plan.stats.projectSiteCodes).toBe(2);
    const byCode = new Map(plan.projectSites.map((s) => [s.code, s.contractNumber]));
    expect(byCode.get('BGSC 01.01.2026')).toBe('BGSC 01.01.2026');
    expect(byCode.get('22512/2025/HDCCTB')).toBe('22512/2025/HDCCTB');
  });

  it('bo qua dong khong co Ma KH/SPCT/HD', () => {
    const plan = planPartnersProjects(
      [voucher([{
        excelRow: 10, warehouseCode: 'KCTY', materialCode: 'A100', materialName: 'x',
        quantity: '5.000', unit: 'Cai',
        partnerCode: '', projectCode: '', contractCode: '',
      }])],
      [],
    );
    expect(plan.suppliers).toHaveLength(0);
    expect(plan.projectSites).toHaveLength(0);
  });
});
