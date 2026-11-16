/**
 * Doc va chuan hoa du lieu Excel goc cua BA.
 *
 * Cong cuu nay CHI DOC file, khong ghi gi vao database.
 * Ket qua la ke hoach da chuan hoa, dung cho ca buoc kho (dry-run) va buoc ghi.
 *
 * Cau truc that cua file goc (da kham pha tren du lieu thuc):
 * - Bang ke: tieu de o dong 8 (1-based); cot: 0 Ngay ct, 1 So Ct, 2/3 Ma Vt /
 *   Ten Vt, 5/6 DVT / So luong, 11 Ma KH, 12 Ma kho, 17 Ma lot.
 * - Danh muc: tieu de o dong 5; cot: 1 Loai vat tu, 2 Ma vat tu, 3 Ten vat tu.
 * - Bao cao kiem kho: tieu de o dong 7 (sheet 'Kho cty'); cot: 2 Ma Vt,
 *   5 Ton dau, 6 SL nhap, 7 SL xuat, 8 Ton cuoi.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as XLSX from 'xlsx';

export type ImportDirection = 'IN' | 'OUT';

/** Mot dong giao dich da chuan hoa tu bang ke Excel. */
export interface NormalizedTransactionLine {
  /** Chi so dong trong file Excel, bat dau tu 1. */
  excelRow: number;
  warehouseCode: string;
  materialCode: string;
  materialName: string;
  quantity: string;
  unit: string;
  /** Ma doi tac (cot "Ma KH"). Dung de seed suppliers (P1.4). */
  partnerCode?: string;
  /** Ma cong trinh (cot "Ma SPCT"). Dung de seed project-sites (P1.4). */
  projectCode?: string;
  /** So hop dong/bao gia (cot "Ma HD"). Ghi vao ProjectSite.contractNumber (P1.4). */
  contractCode?: string;
}

export interface NormalizedVoucher {
  direction: ImportDirection;
  /** Ngay giao dich theo dinh dang YYYY-MM-DD. */
  docDate: string;
  /** So chung tu goc, chua kiem tra trung. */
  docNumber: string;
  /** Ten sheet Excel, dung lam tien to cho sourceLineKey. */
  sheet: string;
  lines: NormalizedTransactionLine[];
}

export interface ChecksumReport {
  ok: boolean;
  checked: number;
  missing: string[];
  mismatched: { name: string; expected: string; actual: string }[];
}

/** File Excel goc, dinh danh theo ten de khong phu thuoc thu tu sap xep. */
export const SOURCE_FILES = {
  inbound: 'BẢNG KÊ NHẬP.xlsx',
  outbound: 'BẢNG KÊ XUẤT.xlsx',
  stocktake: 'BÁO CÁO KIỂM KHO_24.09 (HẰNG) (1).xlsx',
  catalog: 'DANH MỤC VẬT TƯ.xlsx',
  ccdc: 'PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx',
} as const;

export type SourceFileKey = keyof typeof SOURCE_FILES;

const XLSX_MAX_ROWS = 500_000;

/**
 * Mau ten file de nhan dien tung file nguon.
 *
 * KHONG so sanh trung ten voi ten that tren dia: Windows luu ten file
 * tieng Viet theo nhieu dang Unicode (NFC/NFD) va nguoi ta co the them
 * hay bot dau gach. Pattern duoc viet tren dang da chuan hoa (chi con
 * chu cai va chu so) de cong cu khong phu thuoc cach tep ten cua may.
 */
const SOURCE_FILE_PATTERNS: Record<SourceFileKey, RegExp> = {
  inbound: /^bangke(nhap|phieunhap)/,
  outbound: /^bangke(xuat|phieuxuat)/,
  stocktake: /^baocao(kiemkho|kiemkhohang)/,
  catalog: /^danhmuc(vattu|vattu)/,
  ccdc: /^phanloaiccdc/,
};

/**
 * Chuoi khoa de so sanh ten file: bo dau, chi giu chu cai ASCII va chu so,
 * viet thuong.
 *
 * Luu y: phai bo dau TIENG VIET truoc khi loai ky tu dac biet. Neu loai ky
 * tu dac biet truoc, chu co dau (nhu A, O, U) se bi xoa sach va ten file
 * thanh "Bng" thay vi "bang".
 */
function fileKey(name: string): string {
  return (
    name
      .normalize('NFD')
      // Bo dau tieng Viet: dau to hop (U+0300-U+036F).
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\u0111/g, 'd')
      .replace(/\u0110/g, 'D')
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase()
  );
}

/**
 * Tim file nguon trong thu muc du lieu theo mau ten.
 * Neu co nhieu file cung khop, dung file ten co dau XLSX uu tien.
 */
export function resolveSourceFiles(dataDir: string): Record<SourceFileKey, string> {
  const entries = readdirSync(dataDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.xlsx'))
    .map((entry) => entry.name);

  const resolved = {} as Record<SourceFileKey, string>;
  for (const key of Object.keys(SOURCE_FILE_PATTERNS) as SourceFileKey[]) {
    const pattern = SOURCE_FILE_PATTERNS[key];
    const matches = entries.filter((name) => pattern.test(fileKey(name)));
    if (!matches.length) {
      throw new Error(
        `Khong tim thay file nguon cho "${key}" trong ${dataDir}. `
        + `Cac file co: ${entries.join(', ')}`,
      );
    }
    resolved[key] = matches.sort()[0];
  }
  return resolved;
}

/**
 * Doc file CHECKSUMS.txt va tra ve danh sach sha256.
 * File nay duoc sinh boi qa/generate-checksums.py.
 */
export function readChecksums(dataDir: string): Map<string, string> {
  const path = join(dataDir, 'CHECKSUMS.txt');
  if (!existsSync(path)) {
    throw new Error(`Khong tim thay CHECKSUMS.txt tai ${path}`);
  }
  const result = new Map<string, string>();
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = /^([0-9a-f]{64})\s+(.+)$/i.exec(trimmed);
    if (!match) continue;
    result.set(match[2].trim(), match[1].toLowerCase());
  }
  return result;
}

/**
 * Kiem tra toan ven du lieu truoc khi doc.
 * Tra ve bao cao chi tiet de bao loi ro rang; khong dung file nao khi hash lech.
 */
export async function verifyChecksums(dataDir: string): Promise<ChecksumReport> {
  const expected = readChecksums(dataDir);
  const entries = await readdir(dataDir, { withFileTypes: true });
  const report: ChecksumReport = { ok: true, checked: 0, missing: [], mismatched: [] };

  const present = new Set(
    entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
  );

  for (const name of expected.keys()) {
    if (!present.has(name)) {
      report.missing.push(name);
      report.ok = false;
    }
  }

  for (const dirent of entries) {
    if (!dirent.isFile()) continue;
    const name = dirent.name;
    if (!name.toLowerCase().endsWith('.xlsx') && !name.toLowerCase().endsWith('.xls')) {
      continue;
    }
    const want = expected.get(name);
    if (!want) {
      report.missing.push(name);
      report.ok = false;
      continue;
    }
    const actual = createHash('sha256')
      .update(readFileSync(join(dataDir, name)))
      .digest('hex');
    if (actual !== want) {
      report.mismatched.push({ name, expected: want, actual });
      report.ok = false;
    }
    report.checked += 1;
  }

  return report;
}

/** Kiem tra cac file nguon bat buoc deu ton tai trong thu muc du lieu. */
export function assertSourceFilesPresent(dataDir: string): void {
  resolveSourceFiles(dataDir);
}

/** Chuan hoa chuoi: bo khoang trang thua, chuan hoa Unicode. */
export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFC')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}

/**
 * Chuan hoa ma vat tu: cat khoang trang thua o hai dau va viet hoa.
 * Da do du lieu co khoang trang cuoi can cat.
 */
export function normalizeMaterialCode(value: unknown): string {
  return normalizeText(value).toUpperCase();
}

/**
 * Chuan hoa so luong thanh chuoi thap phan co toi da 3 chu so le.
 * Dung chuoi de tranh sai so hoc cua Number voi so thap phan.
 */
export function normalizeQuantity(value: unknown): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '0.000';
    return value.toFixed(3);
  }
  const text = normalizeText(value).replace(/\s/g, '').replace(',', '.');
  if (!text) return '0.000';
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return '0.000';
  return parsed.toFixed(3);
}

/** Chuan hoa ngay giao dich thanh YYYY-MM-DD. */
export function normalizeDate(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') {
    // Excel serial date: so ngay ke tu 1899-12-30.
    const ms = Math.round((value - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  const text = normalizeText(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (slash) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
  }
  return '';
}

type Cell = unknown;

function readSheetRows(workbook: XLSX.WorkBook, sheetName: string): Cell[][] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Cell[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: null,
    raw: true,
  });
  return rows.length > XLSX_MAX_ROWS ? rows.slice(0, XLSX_MAX_ROWS) : rows;
}

/**
 * Tim dong tieu de bang cach doi chieu cac cot biet.
 * File goc co nhieu dong tieu de o tren, nen phai tim theo noi dung cot.
 */
function findHeaderRow(rows: Cell[][], required: string[]): number {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const header = (rows[i] ?? []).map((cell) => normalizeText(cell).toLowerCase());
    const hasAll = required.every((needle) => header.some((cell) => cell.includes(needle)));
    if (hasAll) return i;
  }
  return -1;
}

/** Tim chi so cot theo tieu de, co fallback vi tri mac dinh. */
function columnIndex(header: Cell[], needles: string[], fallback: number): number {
  const labels = header.map((cell) => normalizeText(cell).toLowerCase());
  for (const needle of needles) {
    const index = labels.findIndex((label) => label.includes(needle));
    if (index >= 0) return index;
  }
  return fallback;
}

export interface LedgerReadResult {
  vouchers: NormalizedVoucher[];
  /** So dong Excel bi bo qua vi khong co ma vat tu hoac so luong bang 0. */
  skippedLines: number;
  /** So dong Excel co ma kho rong. */
  missingWarehouseLines: number;
}

/**
 * Doc mot bang ke (nhap hoac xuat) va tra ve danh sach chung tu da chuan hoa.
 * Chi doc, khong ghi gi.
 */
export function readLedger(path: string, direction: ImportDirection): LedgerReadResult {
  const workbook = XLSX.readFile(path, { cellDates: false, dense: true });
  const vouchers: NormalizedVoucher[] = [];
  let skippedLines = 0;
  let missingWarehouseLines = 0;

  for (const sheetName of workbook.SheetNames) {
    const rows = readSheetRows(workbook, sheetName);
    if (!rows.length) continue;

    const headerIndex = findHeaderRow(rows, ['mã vt', 'số lượng']);
    if (headerIndex < 0) continue;

    const header = (rows[headerIndex] ?? []).map((cell) => normalizeText(cell).toLowerCase());

    const colDate = columnIndex(header, ['ngày ct', 'ngày'], 0);
    const colDoc = columnIndex(header, ['số ct', 'số chứng từ'], 1);
    const colMaterial = columnIndex(header, ['mã vt'], direction === 'IN' ? 2 : 3);
    const colMaterialName = columnIndex(header, ['tên vt'], direction === 'IN' ? 3 : 4);
    const colUnit = columnIndex(header, ['đvt'], direction === 'IN' ? 5 : 5);
    const colQuantity = columnIndex(header, ['số lượng'], direction === 'IN' ? 6 : 6);
    const colWarehouse = columnIndex(header, ['mã kho'], direction === 'IN' ? 12 : 12);
    // P1.4: cot doi tac / cong trinh / hop dong de seed suppliers + project-sites.
    // Chu y: 'mã kh' la tien to cua 'mã kho' khi includes(), nhung findIndex quet
    // theo thu tu cot nen cot 11 ('mã kh') trung truoc cot 12 ('mã kho').
    const colPartner = columnIndex(header, ['mã kh'], -1);
    const colProject = columnIndex(header, ['mã spct', 'mã công trình'], -1);
    const colContract = columnIndex(header, ['mã hđ', 'mã hd', 'mã hợp đồng'], -1);

    let current: NormalizedVoucher | null = null;
    let currentKey = '';

    for (let r = headerIndex + 1; r < rows.length; r += 1) {
      const row = rows[r] ?? [];
      const docNumber = normalizeText(row[colDoc]);
      const docDate = normalizeDate(row[colDate]);

      // Mot phieu gom nhieu dong: cung ngay + cung so chung tu + cung kho.
      // Chi tao phieu moi khi khoa (ngay, so ct, kho) doi.
      const warehouseCode = normalizeText(row[colWarehouse]).toUpperCase();
      const key = docDate && docNumber ? `${docDate}|${docNumber}|${warehouseCode}` : '';

      if (key && key !== currentKey) {
        current = { direction, docDate, docNumber, sheet: sheetName, lines: [] };
        vouchers.push(current);
        currentKey = key;
      }

      const materialCode = normalizeMaterialCode(row[colMaterial]);
      const quantity = normalizeQuantity(row[colQuantity]);

      // Dong tong cong: khong co ma vat tu va chi co so luong.
      if (!materialCode) {
        if (quantity !== '0.000') skippedLines += 1;
        continue;
      }
      if (quantity === '0.000') {
        skippedLines += 1;
        continue;
      }
      if (!current) {
        skippedLines += 1;
        continue;
      }

      if (!warehouseCode) missingWarehouseLines += 1;

      current.lines.push({
        excelRow: r + 1,
        warehouseCode,
        materialCode,
        materialName: normalizeText(row[colMaterialName]),
        quantity,
        unit: normalizeText(row[colUnit]),
        partnerCode: colPartner >= 0 ? normalizeText(row[colPartner]).toUpperCase() : '',
        projectCode: colProject >= 0 ? normalizeText(row[colProject]).toUpperCase() : '',
        contractCode: colContract >= 0 ? normalizeText(row[colContract]) : '',
      });
    }
  }

  return {
    vouchers: vouchers.filter((voucher) => voucher.lines.length > 0),
    skippedLines,
    missingWarehouseLines,
  };
}

export interface CatalogEntry {
  category: string;
  name: string;
}

/**
 * Doc danh muc vat tu: ma -> loai vat tu va ten.
 * Ten lay theo danh muc theo quyet dinh D2.
 */
export function readCatalog(path: string): Map<string, CatalogEntry> {
  const workbook = XLSX.readFile(path, { cellDates: false, dense: true });
  const catalog = new Map<string, CatalogEntry>();

  for (const sheetName of workbook.SheetNames) {
    const rows = readSheetRows(workbook, sheetName);
    const headerIndex = findHeaderRow(rows, ['mã vật tư']);
    if (headerIndex < 0) continue;
    const header = (rows[headerIndex] ?? []).map((cell) => normalizeText(cell).toLowerCase());
    const colCategory = columnIndex(header, ['loại vật tư'], 1);
    const colCode = columnIndex(header, ['mã vật tư'], 2);
    const colName = columnIndex(header, ['tên vật tư'], 3);

    for (let r = headerIndex + 1; r < rows.length; r += 1) {
      const row = rows[r] ?? [];
      const code = normalizeMaterialCode(row[colCode]);
      if (!code) continue;
      if (catalog.has(code)) continue;
      catalog.set(code, {
        category: normalizeText(row[colCategory]),
        name: normalizeText(row[colName]),
      });
    }
  }

  return catalog;
}

export interface StocktakeRow {
  excelRow: number;
  warehouseCode: string;
  materialCode: string;
  materialName: string;
  unit: string;
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
}

/**
 * Doc bao cao kiem kho: ton dau, SL nhap, SL xuat, ton cuoi theo (kho, ma).
 * Dung lam dich doi chieu va lam nguon ton dau.
 */
export function readStocktake(path: string): StocktakeRow[] {
  const workbook = XLSX.readFile(path, { cellDates: false, dense: true });
  const rows: StocktakeRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    if (sheetName === 'ĐỀ XUẤT') continue;
    const sheetRows = readSheetRows(workbook, sheetName);
    const headerIndex = findHeaderRow(sheetRows, ['tồn cuối', 'mã vt']);
    if (headerIndex < 0) continue;

    const header = (sheetRows[headerIndex] ?? []).map((cell) => normalizeText(cell).toLowerCase());
    const colCode = columnIndex(header, ['mã vt'], 2);
    const colName = columnIndex(header, ['tên vt'], 3);
    const colUnit = columnIndex(header, ['đvt'], 4);
    const colOpening = columnIndex(header, ['tồn đầu'], 5);
    const colInbound = columnIndex(header, ['sl nhập'], 6);
    const colOutbound = columnIndex(header, ['sl xuất'], 7);
    const colClosing = columnIndex(header, ['tồn cuối'], 8);

    // Ma kho lay tu dong tieu de "Ma kho: [KCTY]" neu co, truoc sheet thu hoi.
    let warehouseCode = '';
    for (let r = 0; r < headerIndex; r += 1) {
      for (const cell of sheetRows[r] ?? []) {
        const match = /mã kho:\s*\[?([A-Za-z0-9_]+)\]?/i.exec(normalizeText(cell));
        if (match) {
          warehouseCode = match[1].toUpperCase();
          break;
        }
      }
      if (warehouseCode) break;
    }
    // Sheet 'Kho thu hồi' co tieu de copy lai [KCTY]; phai dung ten sheet.
    if (/thu hồi/i.test(sheetName)) warehouseCode = 'THUHOI';
    if (!warehouseCode) warehouseCode = sheetName.toUpperCase().replace(/\s+/g, '');

    for (let r = headerIndex + 1; r < sheetRows.length; r += 1) {
      const row = sheetRows[r] ?? [];
      const materialCode = normalizeMaterialCode(row[colCode]);
      if (!materialCode) continue;
      // Dong nhom (vd 'BO XU LY') khong co so luong -> bo qua.
      const closing = normalizeQuantity(row[colClosing]);
      const opening = normalizeQuantity(row[colOpening]);
      const inbound = normalizeQuantity(row[colInbound]);
      const outbound = normalizeQuantity(row[colOutbound]);
      if (opening === '0.000' && inbound === '0.000' && outbound === '0.000' && closing === '0.000') {
        continue;
      }

      rows.push({
        excelRow: r + 1,
        warehouseCode,
        materialCode,
        materialName: normalizeText(row[colName]),
        unit: normalizeText(row[colUnit]),
        opening,
        inbound,
        outbound,
        closing,
      });
    }
  }

  return rows;
}

/**
 * Ma chung tu theo quyet dinh C1: {IN|OUT}:{yyyy-MM-dd}:{doc_no}.
 * Co ngay vi da do 29 phieu nhap + 13 phieu xuat trung so chung tu o nhieu ngay.
 */
/**
 * Ma chung tu theo quyet dinh C1, co bo sung ma kho do do tren du lieu that.
 *
 * Dinh dang: {IN|OUT}:{yyyy-MM-dd}:{doc_no}:{warehouse_code}
 *
 * - Co ngay: da do 29 phieu nhap + 13 phieu xuat trung so chung tu o nhieu ngay.
 * - Co ma kho: 127 phieu xuat (va 3 phieu nhap) co phat sinh o nhieu kho khac
 *   nhau trong cung mot phieu. `inventory-core` kiem tra idempotent theo cap
 *   (sourceType, sourceId) va moi sourceId chi ghi cho MOT kho, nen phai tach
 *   theo kho. Xem docs/02-design/data-import-design.md muc 8.2.
 */
export function buildSourceId(
  direction: ImportDirection,
  docDate: string,
  docNumber: string,
  warehouseCode: string,
): string {
  return `${direction}:${docDate}:${docNumber}:${warehouseCode.toUpperCase()}`;
}

/**
 * Khoa dong theo quyet dinh C4: {sheet}:{excel_row}.
 * De khong sua file goc sau khi import.
 */
export function buildSourceLineKey(sheet: string, excelRow: number): string {
  return `${sheet}:${excelRow}`;
}
