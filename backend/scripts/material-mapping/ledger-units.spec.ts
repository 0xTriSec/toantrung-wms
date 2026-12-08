import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import {
  DEFAULT_BA_DATA_DIR,
  LEDGER_FILES,
  loadUnitsFromLedgers,
  normalizeName,
  normalizeUnit,
  normalizeUnitCode,
  resolveLedgerDir,
  unitFor,
} from './ledger-units';


/**
 * Tao file xlsx nho trong thu muc tam de test.
 *
 * Khong phu thuoc duong dan ben ngoai repo — test phai chay duoc tren moi
 * may (CI khong co file BA cua BA).
 */
function makeLedgerFile(dir: string, fileName: string, rows: unknown[][]): string {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1');
  const path = join(dir, fileName);
  writeFileSync(path, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  return path;
}

/**
 * Tao thu muc tam co 2 file bang ke (nhap + xuat).
 */
function makeLedgerDir(
  inboundRows: unknown[][],
  outboundRows: unknown[][],
): string {
  const dir = mkdtempSync(join(tmpdir(), 'wms-units-'));
  makeLedgerFile(dir, LEDGER_FILES[0], inboundRows);
  makeLedgerFile(dir, LEDGER_FILES[1], outboundRows);
  return dir;
}

/** Tieu de dung chung: "Ngày ct", "Số ct", "Diễn giải", "Mã Vt", "Tên Vt", "ĐVT", ... */
const HEADER = ['Ngày ct', 'Số ct', 'Diễn giải', 'Mã Vt', 'Tên Vt', 'ĐVT', 'Số lượng'];

describe('normalizeUnit', () => {
  it('chuan hoa Ð (U+00D0) -> Đ (U+0110) truoc khi bo dau', () => {
    expect(normalizeUnit('HÐ')).toBe('HD');
  });

  it('ánh xạ ² -> 2', () => {
    expect(normalizeUnit('m²')).toBe('M2');
    expect(normalizeUnit('m2')).toBe('M2');
  });

  it('khong phan biet hoa/thuong va dau', () => {
    expect(normalizeUnit('Cai')).toBe('CAI');
    expect(normalizeUnit('cai')).toBe('CAI');
    expect(normalizeUnit('cái')).toBe('CAI');
    expect(normalizeUnit('mét')).toBe('MET');
    expect(normalizeUnit('Mét')).toBe('MET');
    expect(normalizeUnit('MÉT')).toBe('MET');
  });

  it('cat khoang trang thua', () => {
    expect(normalizeUnit('  Bộ  ')).toBe('BO');
    expect(normalizeUnit('  Cai  ')).toBe('CAI');
  });
});

describe('normalizeCode', () => {
  it('bo dau tieng Viet va cat khoang trang', () => {
    expect(normalizeUnitCode('  n_a35 ')).toBe('N_A35');
    expect(normalizeUnitCode('BỘ XỬ LÝ')).toBe('BO XU LY');
  });

  it('chuan hoa Ð -> Đ truoc khi bo dau', () => {
    // Ð -> Đ -> bo dau -> D
    expect(normalizeUnitCode('ÐB')).toBe('DB');
    expect(normalizeUnitCode('ĐB')).toBe('DB');
  });

  it('giu nguyen dau gach va dau cham', () => {
    expect(normalizeUnitCode('CV-8C-2.5_2')).toBe('CV-8C-2.5_2');
  });

  it('normalizeUnitCode cho ket qua giong normalizeCode', () => {
    expect(normalizeUnitCode('  n_a35 ')).toBe(normalizeUnitCode('  n_a35 '));
  });
});

describe('normalizeName', () => {
  it('bo ky tu dac biet de "Bàn phím , chuột" trung "Bàn phím + Chuột"', () => {
    // Cung hien "Logitech" nhau, chi khac phu "mk345" -> phai tach token.
    expect(normalizeName('Bàn phím , chuột không dây Logitech')).toBe(
      normalizeName('Bàn phím + Chuột không dây Logitech'),
    );
  });

  it('khac phu rieng thi van khac nhau', () => {
    expect(normalizeName('Bàn phím , chuột không dây Logitech mk345')).not.toBe(
      normalizeName('Bàn phím + Chuột không dây Logitech'),
    );
  });

  it('bo dau tieng Viet', () => {
    expect(normalizeName('Khởi động từ 3P18A')).toBe('KHOI DONG TU 3P18A');
    expect(normalizeName('Khởi động từ 3P 18A')).toBe('KHOI DONG TU 3P 18A');
  });
});

describe('loadUnitsFromLedgers', () => {
  let dir: string;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('doc ĐVT theo ma tu ca 2 file bang ke', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'N_A35', 'Bộ xử lý A35', 'Bộ', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'N_A35', 'Bộ xử lý A35', 'Bộ', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(lookup.total).toBe(1);
    expect(unitFor(lookup, 'N_A35')).toBe('BO');
    expect(lookup.conflicting).toHaveLength(0);
  });

  it('ma co 2 ĐVT khac nhau -> vao danh sach xac nhan', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'CAP1.5', 'Dây cáp', 'Cái', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'CAP1.5', 'Dây cáp', 'Kg', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(lookup.conflicting).toHaveLength(1);
    expect(lookup.conflicting[0].code).toBe('CAP1.5');
    expect(lookup.conflicting[0].units.sort()).toEqual(['CAI', 'KG']);
    // Ma co nhieu ĐVT -> khong tra ve gia tri duy nhat.
    expect(unitFor(lookup, 'CAP1.5')).toBeUndefined();
  });

  it('ĐVT kieu khac nhau nhung chuan hoa giong nhau -> khong xung dot', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'D1', 'Dây', 'm²', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'D1', 'Dây', 'm2', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(lookup.conflicting).toHaveLength(0);
    expect(unitFor(lookup, 'D1')).toBe('M2');
  });

  it('Cai/cai/cái -> mot ĐVT duy nhat', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'D2', 'Dây', 'Cai', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'D2', 'Dây', 'cái', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(lookup.conflicting).toHaveLength(0);
    expect(unitFor(lookup, 'D2')).toBe('CAI');
  });

  it('mét/Mét/MÉT -> mot ĐVT duy nhat', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'D3', 'Dây', 'mét', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'D3', 'Dây', 'MÉT', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(lookup.conflicting).toHaveLength(0);
    expect(unitFor(lookup, 'D3')).toBe('MET');
  });

  it('ma khong co trong bang ke -> undefined', () => {
    dir = makeLedgerDir(
      [HEADER, ['01/01/2026', 'PNK1', '', 'N_A35', 'Bộ xử lý A35', 'Bộ', 1]],
      [HEADER, ['01/01/2026', 'PXK1', '', 'N_A35', 'Bộ xử lý A35', 'Bộ', 1]],
    );
    const lookup = loadUnitsFromLedgers(dir);
    expect(unitFor(lookup, 'KHONG_CO')).toBeUndefined();
  });

  it('thu muc khong co file -> tra ve rong, khong nem loi', () => {
    const empty = mkdtempSync(join(tmpdir(), 'wms-units-empty-'));
    try {
      const lookup = loadUnitsFromLedgers(empty);
      expect(lookup.total).toBe(0);
      expect(lookup.conflicting).toHaveLength(0);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe('DEFAULT_BA_DATA_DIR', () => {
  it('la duong dan mac dinh, co the ghi de qua tham so', () => {
    expect(DEFAULT_BA_DATA_DIR).toContain('DSCV');
  });
});

describe('resolveLedgerDir', () => {
  it('them "data" khi thu muc cha khong chua file bang ke', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wms-units-parent-'));
    try {
      mkdirSync(join(dir, 'data'), { recursive: true });
      expect(resolveLedgerDir(dir)).toBe(join(dir, 'data'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('dung nguyen thu muc khi da chua file bang ke', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wms-units-ledger-'));
    try {
      makeLedgerFile(dir, LEDGER_FILES[0], [HEADER]);
      expect(resolveLedgerDir(dir)).toBe(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
