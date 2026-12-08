/**
 * Sinh bang anh xa vat tu da dien va danh sach ra soat (BUOC A - H1/H3/H4).
 *
 * Cong tool nay CHI DOC:
 * - `qa/data/mapping-proposal.csv` (bang goc, KHONG bi ghi de)
 * - `qa/data/catalog-lookup.csv` (287 ma danh muc chuan)
 * - bang `materials` trong DB (chi SELECT)
 * - bang ke BA (`BẢNG KÊ NHẬP.xlsx` / `BẢNG KÊ XUẤT.xlsx`) - lay ĐVT
 * - `Vat_tu_thap_phan.xlsx` (20 ma thap phan)
 * - `Nguong_canh_bao_nhap_kho.xlsx` (180 ma nguong canh bao)
 *
 * Va GHI RA:
 * - `qa/data/mapping-proposal.filled.csv` (bang moi, co them cot)
 * - `qa/data/review/` (danh sach ra soat gui BA)
 *
 * KHONG ghi gi vao database. Khong tu dat `trang_thai=da_duyet` - chi BA moi
 * duyet duoc (R9).
 *
 * ---------------------------------------------------------------------------
 * CACH CHAY
 * ---------------------------------------------------------------------------
 *   # mac dinh: BA_DATA_DIR hoac thu muc data mac dinh
 *   npx ts-node scripts/material-mapping/generate-filled-mapping.ts
 *
 *   # chi dinh thu muc du lieu BA
 *   npx ts-node scripts/material-mapping/generate-filled-mapping.ts --data-dir "E:/UTH-2026/HKDN/DSCV"
 *
 *   # hoac qua bien moi truong
 *   $env:BA_DATA_DIR = 'E:/UTH-2026/HKDN/DSCV'
 *
 * Thu muc du lieu BA can chua:
 *   <data-dir>/Vat_tu_thap_phan.xlsx
 *   <data-dir>/Nguong_canh_bao_nhap_kho.xlsx
 *   <data-dir>/data/BẢNG KÊ NHẬP.xlsx
 *   <data-dir>/data/BẢNG KÊ XUẤT.xlsx
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { PrismaClient } from '@prisma/client';
import {
  buildCatalog,
  catalogKey,
  findMergeCandidates,
  findCodeCollisions,
  findNameMismatches,
  hasSourceSuffix,
  isContractLikeCode,
  isDirectSaleDevice,
  normalizeText,
  normalizeUnit,
  normalizeUnitCode,
  suggestCatalogCode,
  type CatalogEntry,
  type QuantityType,
} from './normalize';
import {
  DEFAULT_BA_DATA_DIR,
  loadUnitsFromLedgers,
  resolveLedgerDir,
  type UnitLookup,
} from './ledger-units';
import {
  buildNewMaterialProposals,
  writeAliasCsv,
  writeCsvBom,
  writeProposalXlsx,
  NEW_MATERIAL_COLUMNS,
  type AliasRow,
  type NewMaterialProposal,
} from './new-material-proposal';

const QA_DATA = join(__dirname, '..', '..', '..', 'qa', 'data');
const REVIEW_DIR = join(QA_DATA, 'review');

const SOURCE_CSV = join(QA_DATA, 'mapping-proposal.csv');
const OUT_CSV = join(QA_DATA, 'mapping-proposal.filled.csv');
const CATALOG_CSV = join(QA_DATA, 'catalog-lookup.csv');

/** Cot goc cua bang anh xa (khong doi). */
const ORIGINAL_COLUMNS = [
  'ledger_code',
  'catalog_code',
  'ten_vat_tu_bang_ke',
  'ten_vat_tu_danh_muc',
  'kho',
  'so_luong_nhap',
  'so_luong_xuat',
  'ton_dau_bien_ban',
  'ton_cuoi_bien_ban',
  'thuc_kiem',
  'co_giao_dich',
  'can_map',
  'de_xuat_ma',
  'trang_thai',
  'ly_do',
  'can_ba_xac_nhan',
];

/** Cot them moi (R9 + BA yeu cau buoc A.2). */
const EXTRA_COLUMNS = [
  'quy_tac_ap_dung',
  'quantity_type_de_xuat',
  'dvt_tu_bang_ke',
  'ung_vien_gop',
  'ghi_chu_ten_lech',
  'va_cham_ma',
];

/** Chi so cot trong mang dong da ghi. */
const IDX = {
  ledgerCode: 0,
  catalogCode: 1,
  tenBangKe: 2,
  tenDanhMuc: 3,
  kho: 4,
  soLuongNhap: 5,
  soLuongXuat: 6,
  tonDau: 7,
  tonCuoi: 8,
  trangThai: 13,
  lyDo: 14,
  canBaXacNhan: 15,
  quyTac: 16,
  quantityType: 17,
  dvtBangKe: 18,
  ungVienGop: 19,
  ghiChuTenLech: 20,
};

// ---------------------------------------------------------------------------
// Tham so CLI
// ---------------------------------------------------------------------------

/**
 * Doc thu muc du lieu BA.
 *
 * Uu tien: `--data-dir` -> bien moi truong `BA_DATA_DIR` -> mac dinh.
 */
function resolveDataDir(argv: string[]): string {
  const flagIndex = argv.findIndex((arg) => arg === '--data-dir' || arg === '--dataDir');
  if (flagIndex >= 0) {
    const value = argv[flagIndex + 1];
    if (value && !value.startsWith('--')) return value;
  }
  const inline = argv.find((arg) => arg.startsWith('--data-dir='));
  if (inline) return inline.slice('--data-dir='.length);
  return process.env.BA_DATA_DIR?.trim() || DEFAULT_BA_DATA_DIR;
}

// ---------------------------------------------------------------------------
// Doc CSV
// ---------------------------------------------------------------------------

/** Tach dong CSV, ho tro dau nhay trong chuoi. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

/** Doc file CSV thanh danh sach doi tuong co header. */
function readCsv(path: string): { header: string[]; rows: string[][] } {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (!lines.length) return { header: [], rows: [] };
  const header = splitCsvLine(lines[0]).map((cell) => cell.trim());
  const rows = lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    while (cells.length < header.length) cells.push('');
    return cells;
  });
  return { header, rows };
}

/** Ghi CSV (BOM de Excel mo dung dau co dau tieng Viet). */
function writeCsv(path: string, header: string[], rows: string[][]): void {
  const escape = (value: string): string => {
    const text = value ?? '';
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))];
  writeFileSync(path, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

// ---------------------------------------------------------------------------
// Nguon du lieu
// ---------------------------------------------------------------------------

/** Danh muc 287 ma chuan (tu CSV). */
function loadCatalogCsv(): CatalogEntry[] {
  const { rows } = readCsv(CATALOG_CSV);
  return buildCatalog(
    rows
      .filter((row) => (row[0] || '').trim())
      .map((row) => ({
        code: row[0].trim(),
        name: (row[1] || '').trim(),
        category: (row[2] || '').trim(),
      })),
  );
}

/**
 * Doc ma vat tu that trong DB.
 *
 * Dung `DATABASE_URL` tro toi DB. KHONG ghi gi.
 */
async function loadCatalogFromDb(): Promise<CatalogEntry[]> {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ code: string; name: string; category: string }>>(
      'SELECT code, name, category FROM materials',
    );
    return buildCatalog(rows.map((row) => ({ code: row.code, name: row.name, category: row.category })));
  } finally {
    await prisma.$disconnect();
  }
}

/** Doc 20 ma thap phan tu file BA. */
interface DecimalRow {
  code: string;
  name: string;
  unit: string;
  /** Troi ve nhom VTxxx neu BA chi ro. */
  vtRef: string;
}

function loadDecimalRows(dataDir: string): DecimalRow[] {
  const workbook = XLSX.readFile(join(dataDir, 'Vat_tu_thap_phan.xlsx'), {
    cellDates: false,
    dense: true,
  });
  const sheet = workbook.Sheets['Vật tư thập phân'] ?? workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
  // Tim dong tieu de that de loai bo khoi du lieu.
  // Dung so sanh CHINH XAC (khong `includes`) — dong mo ta o dong 1 cung chua
  // cum "mã vật tư" trong van ban, se khong duoc dung nham.
  const headerIndex = rows.findIndex((row) => {
    const cells = (row ?? []).map((cell) => normalizeText(cell).toLowerCase());
    return cells.some((cell) => cell === 'mã vật tư' || cell === 'mã vt');
  });
  const result: DecimalRow[] = [];
  for (const row of rows.slice(Math.max(headerIndex, 0) + 1)) {
    const code = normalizeText(row[1]);
    if (!code) continue;
    if (/^\d+$/.test(code)) continue; // cot STT
    result.push({
      code,
      name: normalizeText(row[2]),
      unit: normalizeText(row[3]),
      vtRef: normalizeText(row[4]),
    });
  }
  return result;
}

/**
 * Doc 180 ma nguong canh bao tu file BA (sheet "Ngưỡng cảnh báo").
 *
 * Chi dung de DOI CHIEU ĐVT — khong dung de anh xa ma.
 */
interface ThresholdRow {
  code: string;
  name: string;
  unit: string;
  group: string;
}

function loadThresholdRows(dataDir: string): ThresholdRow[] {
  const workbook = XLSX.readFile(join(dataDir, 'Nguong_canh_bao_nhap_kho.xlsx'), {
    cellDates: false,
    dense: true,
  });
  const sheet = workbook.Sheets['Ngưỡng cảnh báo'] ?? workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
  // Tim dong tieu de that de loai bo khoi du lieu (dong "Mã VT | Tên vật tư | ĐVT").
  // Dung so sanh CHINH XAC cho cot "Mã VT" — cac dong mo ta o tren cung chua
  // cum tu trong van ban.
  const headerIndex = rows.findIndex((row) => {
    const cells = (row ?? []).map((cell) => normalizeText(cell).toLowerCase());
    return cells.some((cell) => cell === 'mã vt' || cell === 'mã vật tư');
  });
  const result: ThresholdRow[] = [];
  for (const row of rows.slice(Math.max(headerIndex, 0) + 1)) {
    const code = normalizeText(row[3]);
    if (!code) continue;
    if (/^\d+$/.test(code)) continue; // cot STT
    result.push({
      code,
      name: normalizeText(row[4]),
      unit: normalizeText(row[5]),
      group: normalizeText(row[16]),
    });
  }
  return result;
}

/**
 * Khoa so sanh ma: bo dau + cat khoang trang thua.
 *
 * Dung khi so khop ma giua file BA va CSV anh xa — hai nguon co the khac
 * nhau ve dau cach (vi du 'ALU 0.07' vs 'ALU 0.07 ').
 *
 * DUNG CHUNG ham `normalizeUnitCode` voi ma o bang ke (BA cau 4).
 */
const codeKey = normalizeUnitCode;

// ---------------------------------------------------------------------------
/**
 * Goi y nhom vat tu cho dong `can_ba_dien`.
 *
 * Uu tien: kiem tra tien to trong ten (vd "Bộ xử lý" -> "BỘ XỬ LÝ"),
 * sau do do khop token voi ten trong danh muc chuan.
 */
function suggestGroupFor(ten: string, catalog: CatalogEntry[]): string {
  const cleaned = normalizeText(ten);
  if (!cleaned) return '';
  // 1. Tien do la nhom vat tu trong danh muc (VD: "BỘ XỬ LÝ").
  const groups = new Set<string>();
  for (const entry of catalog) {
    if (!entry.category) continue;
    groups.add(entry.category.toUpperCase());
  }
  const upper = cleaned.toUpperCase();
  for (const group of groups) {
    if (group.length >= 3 && upper.includes(group)) return group;
  }
  // 2. Khop token voi ten danh muc chuan.
  const tokens = new Set(
    cleaned
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((token) => token.length >= 3),
  );
  if (!tokens.size) return '';
  let best = { group: '', score: 0 };
  for (const entry of catalog) {
    if (!entry.name) continue;
    const nameTokens = new Set(
      entry.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((token) => token.length >= 3),
    );
    if (!nameTokens.size) continue;
    let score = 0;
    tokens.forEach((token) => {
      if (nameTokens.has(token)) score += 1;
    });
    if (score > best.score) best = { group: entry.category, score };
  }
  return best.score > 0 ? best.group : '';
}

/** Chuan hoa ma de so sanh (dung chung ham voi bang ke — BA cau 4). */
const normalizedLedgerCode = normalizeUnitCode;

/**
 * Doc so luong tu o co so chieu nhat (hyphen -> dau phay -> cham).
 *
 * `-1.234,56` -> `-1234.56`
 */
function parseQty(value: unknown): number {
  const text = normalizeText(value).replace(/\s/g, '');
  if (!text) return 0;
  const negative = text.startsWith('-');
  const digits = text.replace(/[^0-9,.]/g, '');
  const lastComma = digits.lastIndexOf(',');
  const lastDot = digits.lastIndexOf('.');
  let normalized = digits;
  if (lastComma > lastDot) {
    normalized = digits.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = digits.replace(/,/g, '');
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -parsed : parsed;
}
// Bien / quy tac
// ---------------------------------------------------------------------------

/**
 * Bao "ung vien gop" cho ma (R6).
 *
 * BA noi ro: KHONG tu gop. Chi ghi nhan.
 */
function buildMergeIndex(
  rows: Array<{ code: string; ten: string; unit: string }>,
): Map<string, string> {
  const candidates = findMergeCandidates(
    rows.map((row) => ({ ledgerCode: row.code, ten: row.ten, unit: row.unit })),
  );
  const index = new Map<string, string>();
  for (const candidate of candidates) {
    for (const code of candidate.group) {
      index.set(code, candidate.group.filter((other) => other !== code).join(' | '));
    }
  }
  return index;
}

// ---------------------------------------------------------------------------
// Chu trinh chinh
// ---------------------------------------------------------------------------

interface Stats {
  total: number;
  byStatus: Record<string, number>;
  autoMapped: number;
  decimalMatched: number;
  decimalUnmatched: number;
  mergeCandidates: number;
  /** So ma co >= 2 ĐVT khac nhau sau chuan hoa. */
  unitConflicts: number;
  /** So ma co ĐVT tu bang ke. */
  unitsResolved: number;
  /** So ma trong bang ke nhung khong co trong CSV anh xa. */
  unitsOrphan: number;
}

async function main(): Promise<void> {
  const dataDir = resolveDataDir(process.argv.slice(2));
  console.log(`Thu muc du lieu BA: ${dataDir}`);

  let dbCatalog: CatalogEntry[] = [];
  try {
    dbCatalog = await loadCatalogFromDb();
  } catch (error) {
    console.warn('[CANH BAO] Khong doc duoc bang materials tu DB:', (error as Error).message);
  }

  const csvCatalog = loadCatalogCsv();
  // Danh muc thuc te = ma TON TAI trong DB (R1: "chi ghi catalog_code khi ma do
  // ton tai that trong DB"). Danh muc CSV dung lam fallback de bao loi.
  const dbKeys = new Set(dbCatalog.map((entry) => entry.key));
  const catalog = csvCatalog.map((entry) => ({ ...entry, existsInDb: dbKeys.has(entry.key) }));
  const byKey = new Map(catalog.map((entry) => [entry.key, entry]));

  console.log(`Danh muc CSV: ${csvCatalog.length} ma | DB: ${dbCatalog.length} ma`);
  console.log(`Ma trong CSV co that trong DB: ${catalog.filter((e) => e.existsInDb).length}/${catalog.length}`);

  // --- Bang anh xa goc ---
  const { header, rows } = readCsv(SOURCE_CSV);
  const colIndex = Object.fromEntries(header.map((name, index) => [name, index]));
  const get = (row: string[], name: string): string => (row[colIndex[name]] ?? '').trim();

  // --- ĐVT tu bang ke (R6) ---
  const ledgerDir = resolveLedgerDir(dataDir);
  const units: UnitLookup = loadUnitsFromLedgers(ledgerDir);
  console.log(`\nThu muc bang ke: ${ledgerDir}`);
  console.log(`\nĐVT tu bang ke: ${units.total} ma`);
  console.log(`Ma co >= 2 ĐVT khac nhau (can BA xac nhan): ${units.conflicting.length}`);
  if (units.conflicting.length) {
    for (const item of units.conflicting.slice(0, 20)) {
      console.log(`  ${item.code}: ${item.units.join(' | ')}`);
    }
    if (units.conflicting.length > 20) {
      console.log(`  ... va ${units.conflicting.length - 20} ma khac`);
    }
  }

  // --- Danh sach gop (R6) ---
  const mergeIndex = buildMergeIndex(
    rows.map((row) => ({
      code: get(row, 'ledger_code'),
      ten: get(row, 'ten_vat_tu_bang_ke'),
      // ĐVT THAT tu bang ke. Neu ma khong co trong bang ke -> de trong, khong
      // dung ten lam ĐVT (BĐ run truoc da sai nhu vay).
      unit: units.byCode.get(codeKey(get(row, 'ledger_code')))?.size === 1
        ? [...(units.byCode.get(codeKey(get(row, 'ledger_code'))) ?? [])][0]
        : '',
    })),
  );

  // --- Ten lech (R7) ---
  const nameMismatchList = findNameMismatches(
    rows.map((row) => ({ ledgerCode: get(row, 'ledger_code'), ten: get(row, 'ten_vat_tu_bang_ke') })),
    csvCatalog,
  );
  const mismatchIndex = new Map(nameMismatchList.map((item) => [item.ledgerCode, item]));

  // --- 20 ma thap phan (R8) ---
  // 180 ma nguong canh bao (chi de gan nhom uu tien 1 cho de xuat ma moi).
  let thresholdCodes: string[] = [];
  try {
    thresholdCodes = loadThresholdRows(dataDir).map((item) => codeKey(item.code));
  } catch (error) {
    console.warn('[CANH BAO] Khong doc duoc file nguong canh bao:', (error as Error).message);
  }
  const thresholdCodeSet = new Set(thresholdCodes);

  const decimalRows = loadDecimalRows(dataDir);
  const decimalCodes = new Set(decimalRows.map((row) => codeKey(row.code)));
  /** Ma chuan -> nguon la ma thap phan nao. */
  const decimalByCatalog = new Map<string, { code: string; source: string }>();
  /** Ma chuan -> nhom VTxxx ma BA tro. */
  const decimalVtRef = new Map<string, string>();
  for (const row of decimalRows) {
    const suggestion = suggestCatalogCode(row.code, csvCatalog);
    if (suggestion.catalogCode) {
      decimalByCatalog.set(suggestion.catalogCode, { code: row.code, source: suggestion.rule });
    }
    const vtMatch = /VT\d+/.exec(row.vtRef);
    if (vtMatch) decimalVtRef.set(codeKey(row.code), vtMatch[0]);
  }

  /**
   * Ma thap phan -> ma nhom `VTxxx` ba chi ro.
   *
   * Nhom `VTxxx` KHONG nam trong 287 ma danh muc chuan ma nam trong DB
   * (24 ma `VT001`–`VT027`). Nen can doi chieu them voi DB.
   */
  const dbByKey = new Map(dbCatalog.map((entry) => [entry.key, entry]));
  const decimalVtCatalog = new Map<string, string>();
  for (const row of decimalRows) {
    const vtMatch = /VT\d+/.exec(row.vtRef);
    if (!vtMatch) continue;
    const vtEntry = dbByKey.get(catalogKey(vtMatch[0]));
    if (vtEntry) decimalVtCatalog.set(codeKey(row.code), vtEntry.code);
  }

  // --- Va cham ma: 2 ma so khac nhau chuan hoa ve cung 1 ma (BA 2026-12-06) ---
  const collisionList = findCodeCollisions(
    rows.map((row) => ({ ledgerCode: get(row, 'ledger_code'), ten: get(row, 'ten_vat_tu_bang_ke') })),
  );
  /** Ma so -> danh sach ma so khac trung chuan hoa. */
  const collisionCodes = new Map<string, string>();
  for (const collision of collisionList) {
    for (const rawCode of collision.rawCodes) {
      const others = collision.rawCodes.filter((item) => item !== rawCode).join(' | ');
      collisionCodes.set(rawCode, others);
    }
  }

  // --- Vong chinh ---
  const outRows: string[][] = [];
  const stats: Stats = {
    total: 0,
    byStatus: {},
    autoMapped: 0,
    decimalMatched: 0,
    decimalUnmatched: 0,
    mergeCandidates: 0,
    unitConflicts: 0,
    unitsResolved: 0,
    unitsOrphan: 0,
  };
  const review = {
    canBaDien: [] as string[][],
    contract: [] as string[][],
    decimal: [] as string[][],
    directSale: [] as string[][],
    unitConflict: [] as string[][],
    newMaterials: [] as NewMaterialProposal[],
    aliases: [] as AliasRow[],
  };

  for (const row of rows) {
    const ledgerCode = get(row, 'ledger_code');
    if (!ledgerCode) continue;

    const ten = get(row, 'ten_vat_tu_bang_ke');
    const existingStatus = get(row, 'trang_thai');
    const existingProposal = get(row, 'de_xuat_ma');

    let status = existingStatus;
    let catalogCode = '';
    let rule = '';
    let reason = '';
    let canMap = get(row, 'can_map');
    let needBaConfirm = get(row, 'can_ba_xac_nhan');
    const mismatch = mismatchIndex.get(ledgerCode);
    /** R1 co that khop ma danh muc hay khong (khong phu thuoc bien `catalogCode` bi R5/R6 sua). */
    let r1MatchedCatalog = false;
    /** Dong nay can TAO MA MOI (R1 khong khop danh muc) — khong phai chi chon lai ma. */
    let canCreateNewMaterial = false;

    // ĐVT tu bang ke (gia tri duy nhat sau chuan hoa).
    const unitSet = units.byCode.get(codeKey(ledgerCode));
    const dvtBangKe = unitSet && unitSet.size === 1 ? [...unitSet][0] : '';

    // R4: chung tu hop dong / bao gia -> loai tru.
    // BA 2026-12-06: KHONG duoc tu loai dong chung tu neu con ton hoac nhap/xuat lech.
    // Dinh nghia "co phat sinh": ton cuoi > 0 | thuc kiem > 0 | ton dau > 0 | nhap != xuat.
    const qtyNhap = parseQty(get(row, 'so_luong_nhap'));
    const qtyXuat = parseQty(get(row, 'so_luong_xuat'));
    const tonDau = parseQty(get(row, 'ton_dau_bien_ban'));
    const tonCuoi = parseQty(get(row, 'ton_cuoi_bien_ban'));
    const thucKiem = parseQty(get(row, 'thuc_kiem'));
    const coPhatSinh =
      tonCuoi > 0 || thucKiem > 0 || tonDau > 0 || qtyNhap !== qtyXuat;
    const lyDoPhatSinh = [
      tonCuoi > 0 ? `ton cuoi ${tonCuoi}` : '',
      thucKiem > 0 ? `thuc kiem ${thucKiem}` : '',
      tonDau > 0 ? `ton dau ${tonDau}` : '',
      qtyNhap !== qtyXuat ? `nhap ${qtyNhap} != xuat ${qtyXuat}` : '',
    ]
      .filter(Boolean)
      .join(', ');

    if (isContractLikeCode(ledgerCode)) {
      if (coPhatSinh) {
        // Co phat sinh (ton / nhap-xuat lech) -> KHONG tu loai, chuyen sang ra soat.
        status = 'can_ba_dien';
        catalogCode = '';
        canMap = 'khong';
        needBaConfirm = 'co';
        rule = 'R4 (co phat sinh)';
        canCreateNewMaterial = false;
        reason = `Ma chung tu hop dong nhung co phat sinh (${lyDoPhatSinh}) - BA quyet dinh`;
        review.contract.push([ledgerCode, ten, 'R4 (co phat sinh)', lyDoPhatSinh]);
      } else {
        status = 'loai_tru_chung_tu';
        catalogCode = '';
        canMap = 'khong';
        needBaConfirm = 'khong';
        rule = 'R4';
        reason = 'Chung tu hop dong / bao gia / phu luc - khong phai ma vat tu';
        review.contract.push([ledgerCode, ten, 'R4', '']);
      }
    } else if (existingStatus === 'hop_dong_bao_gia') {
      // Dong goc da gan nhan hop dong/bao gia nhung khong khop mau R4 -> giu lai,
      // bao cho BA xem lai. BA 2026-12-06: van ap dung guard phat sinh.
      if (coPhatSinh) {
        status = 'can_ba_dien';
        catalogCode = '';
        canMap = 'khong';
        needBaConfirm = 'co';
        rule = 'R4 (theo mau goc) + co phat sinh';
        reason = `Ma hop dong/bao gia nhung co phat sinh (${lyDoPhatSinh}) - BA quyet dinh`;
        review.contract.push([ledgerCode, ten, 'R4 (co phat sinh)', lyDoPhatSinh]);
      } else {
        status = 'loai_tru_chung_tu';
        catalogCode = '';
        canMap = 'khong';
        needBaConfirm = 'co';
        rule = 'R4 (theo mau goc)';
        reason = 'Ma hop dong/bao gia (nhan tay tu lan sinh proposal)';
        review.contract.push([ledgerCode, ten, 'R4 (mau goc)', '']);
      }
    } else {
      const suggestion = suggestCatalogCode(ledgerCode, csvCatalog);
      const entry = byKey.get(suggestion.matchedKey);

      if (suggestion.catalogCode && entry?.existsInDb) {
        // Ma co that trong DB -> de xuat.
        catalogCode = entry.code;
        r1MatchedCatalog = true;
        status = 'de_xuat';
        rule = suggestion.rule;
        reason = `Khop danh muc chuan: ${entry.code}${entry.name ? ` (${entry.name})` : ''}`;
        needBaConfirm = 'khong';
        stats.autoMapped += 1;
      } else if (suggestion.catalogCode && entry && !entry.existsInDb) {
        // Ma trong danh muc CSV nhung khong co trong DB -> can BA xac nhan.
        catalogCode = '';
        status = 'can_ba_dien';
        rule = suggestion.rule;
        reason = `Ma ${entry.code} khong ton tai trong DB`;
        needBaConfirm = 'co';
        review.canBaDien.push([ledgerCode, ten, entry.code, reason]);
      } else {
        catalogCode = '';
        status = 'can_ba_dien';
        rule = 'khong_khop_danh_muc';
        reason = 'Khong tu suy luat duoc, can BA dien';
        canCreateNewMaterial = true;
        canCreateNewMaterial = true;
        needBaConfirm = 'co';
        review.canBaDien.push([ledgerCode, ten, '', reason]);
      }

      // R5: thiet bi ban thang theo du an.
      if (
        isDirectSaleDevice({
          soLuongNhap: get(row, 'so_luong_nhap'),
          soLuongXuat: get(row, 'so_luong_xuat'),
          tonDau: get(row, 'ton_dau_bien_ban'),
          tonCuoi: get(row, 'ton_cuoi_bien_ban'),
          ten,
        })
      ) {
        status = 'can_ba_dien';
        reason = 'R5: thiet bi ban thang theo du an - khong tu tao vat tu';
        canCreateNewMaterial = false;
        canCreateNewMaterial = false;
        needBaConfirm = 'co';
        review.directSale.push([ledgerCode, ten, reason]);
      }

      // R6: ung vien gop.
      const mergeWith = mergeIndex.get(ledgerCode);
      if (mergeWith) {
        status = 'ung_vien_gop';
        needBaConfirm = 'co';
        reason = `R6: cung ten + cung DVT voi ${mergeWith} - BA quyet dinh gop`;
      }

      // R7: ten lech / nghi go nham.
      // BA 2026-12-06: R1 da khop ma danh muc -> ten khop la BIET DANH (alias),
      // KHONG phai "ten lech" can BA quyet dinh. Chi danh sach bao ghi nhung dong
      // CHUA co ma (R1 khong khop) — day moi la truong hop BA phai chon ma.
      if (mismatch && !r1MatchedCatalog) {
        status = 'ten_lech';
        needBaConfirm = 'co';
        reason = `R7: ten "${ten}" vs danh muc "${mismatch.tenDanhMuc}" (${mismatch.similarity})`;
      } else if (mismatch && r1MatchedCatalog && mismatch.kind === 'khac_san_pham') {
        // BA 2026-12-06: R1 khop ma danh muc nhung ten so KHAC HAN (khac san pham)
        // -> KHONG de la `de_xuat`, phai chuyen sang `can_ba_dien` de BA xac nhan.
        status = 'can_ba_dien';
        catalogCode = '';
        needBaConfirm = 'co';
        reason = `R7: ma khop ${mismatch.catalogCode} nhung ten so "${ten}" khac san pham voi "${mismatch.tenDanhMuc}" - BA xac nhan`;
        canCreateNewMaterial = false;
        canCreateNewMaterial = false;
        review.canBaDien.push([ledgerCode, ten, mismatch.catalogCode, reason]);
      }
    }

    // Thu thap de xuat ma moi (BA 2026-12-06): chi dong `can_ba_dien` cua R1,
    // KHONG phai dong R5 (thiet bi ban thang) hay R7 (ten lech).
    const inThreshold180 = thresholdCodeSet.has(normalizedLedgerCode(ledgerCode));
    const inDecimal20 = decimalCodes.has(normalizedLedgerCode(ledgerCode));
    const hasStock = tonCuoi > 0 || thucKiem > 0 || tonDau > 0;
    if (canCreateNewMaterial && status === 'can_ba_dien') {
      review.newMaterials.push({
        priority: hasStock || inThreshold180 || inDecimal20 ? 1 : 2,
        proposedCode: ledgerCode,
        name: ten,
        unit: dvtBangKe,
        suggestedGroup: suggestGroupFor(ten, csvCatalog),
        sourceCodes: [ledgerCode],
        sourceRowCount: 1,
        closingStock: tonCuoi,
        actualCount: thucKiem,
        inThreshold180,
        inDecimal20,
        reason,
      });
    }

    // Alias: ten so -> ten danh muc chuan (BA: khong sua ten, giu ten chuan, ten so la alias).
    if (mismatch && mismatch.catalogCode) {
      review.aliases.push({
        catalogCode: mismatch.catalogCode,
        catalogName: mismatch.tenDanhMuc,
        aliasName: ten,
        ledgerCode,
        kind: mismatch.kind,
      });
    }

    // R3: hau to nguon -> can BA xac nhan them.
    if (hasSourceSuffix(ledgerCode) && status === 'de_xuat') {
      needBaConfirm = 'co';
      reason += ' | R3: co hau to nguon (tang/den bu/demo/free)';
    }

    // R2: ma R_ -> cung vat tu, kho THUHOI.
    if (/^R_/i.test(ledgerCode)) {
      reason += ' | R2: hang thu hoi - cung vat tu, kho THUHOI';
    }

    // ĐVT xung dot -> can BA xac nhan.
    if (unitSet && unitSet.size > 1) {
      stats.unitConflicts += 1;
      needBaConfirm = 'co';
      reason += ` | ĐVT xung dot: ${[...unitSet].sort().join(' | ')}`;
      review.unitConflict.push([
        ledgerCode,
        ten,
        [...unitSet].sort().join(' | '),
        'Bang ke co >= 2 ĐVT khac nhau - BA chon gia tri dung',
      ]);
    } else if (dvtBangKe) {
      stats.unitsResolved += 1;
    }

    // R8: co thap phan hay khong.
    let quantityType: QuantityType = 'INTEGER';
    const normalizedLedger = codeKey(ledgerCode);
    if (decimalCodes.has(normalizedLedger)) {
      quantityType = 'DECIMAL';
      const vtRef = decimalVtRef.get(normalizedLedger) ?? '';
      const vtCatalog = decimalVtCatalog.get(normalizedLedger) ?? '';
      if (catalogCode) {
        stats.decimalMatched += 1;
        review.decimal.push([
          ledgerCode,
          ten,
          catalogCode,
          `Khop danh muc${vtRef ? ` (nhom ${vtRef})` : ''}`,
          quantityType,
        ]);
      } else if (vtCatalog) {
        // BA tro ve nhom `VTxxx` — ma nhom nay TON TAI trong DB nhung ma chi
        // tiet (vi du `BSTDDEN`) thi chua co -> can tao moi, gan vao nhom.
        stats.decimalMatched += 1;
        review.decimal.push([
          ledgerCode,
          ten,
          vtCatalog,
          `Can tao moi, gan vao nhom ${vtCatalog}`,
          quantityType,
        ]);
      } else {
        stats.decimalUnmatched += 1;
        review.decimal.push([
          ledgerCode,
          ten,
          vtRef ? `can_tao_moi (nhom ${vtRef})` : 'can_tao_moi',
          'Chua co trong danh muc',
          quantityType,
        ]);
      }
    } else if (catalogCode) {
      // Ma khac trong danh muc cung co thap phan (do gop) -> gan DECIMAL.
      const decimalForCode = decimalByCatalog.get(catalogCode);
      if (decimalForCode) {
        quantityType = 'DECIMAL';
        stats.decimalMatched += 1;
        review.decimal.push([
          ledgerCode,
          ten,
          catalogCode,
          `Gop voi ${decimalForCode.code} (${decimalForCode.source})`,
          quantityType,
        ]);
      }
    }

    // R8: `ALU 0.07` - dau cham la do day, KHONG phai so thap phan cua so luong.
    if (/^ALU 0\.0\d$/.test(normalizedLedger)) {
      quantityType = 'INTEGER';
    }

    const mergeWith = mergeIndex.get(ledgerCode) ?? '';

    stats.total += 1;
    stats.byStatus[status] = (stats.byStatus[status] ?? 0) + 1;

    outRows.push([
      ledgerCode,
      catalogCode,
      ten,
      catalogCode ? (byKey.get(catalogKey(catalogCode))?.name ?? '') : '',
      get(row, 'kho'),
      get(row, 'so_luong_nhap'),
      get(row, 'so_luong_xuat'),
      get(row, 'ton_dau_bien_ban'),
      get(row, 'ton_cuoi_bien_ban'),
      get(row, 'thuc_kiem'),
      get(row, 'co_giao_dich'),
      canMap,
      existingProposal,
      status,
      reason,
      needBaConfirm,
      // Cot moi:
      rule,
      quantityType,
      dvtBangKe,
      mergeWith,
      mismatch ? `${mismatch.tenBangKe} ~ ${mismatch.tenDanhMuc} (${mismatch.similarity})` : '',
      collisionCodes.has(ledgerCode) ? collisionCodes.get(ledgerCode) ?? '' : '',
    ]);
  }

  stats.mergeCandidates = mergeIndex.size;

  // --- Đoi chieu ĐVT voi 180 ma nguong + 20 ma thap phan ---
  const crossCheck = runUnitCrossCheck(dataDir, units);

  // --- Ghi bang moi ---
  writeCsv(OUT_CSV, [...ORIGINAL_COLUMNS, ...EXTRA_COLUMNS], outRows);
  console.log(`\nDa ghi ${outRows.length} dong vao ${OUT_CSV}`);

  // --- Ghi danh sach ra soat ---
  mkdirSync(REVIEW_DIR, { recursive: true });
  writeCsv(
    join(REVIEW_DIR, 'a-can-ba-dien.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'de_xuat_ma', 'ly_do'],
    review.canBaDien,
  );
  writeCsv(
    join(REVIEW_DIR, 'b-ung-vien-gop.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'dvt', 'ung_vien_gop', 'ly_do'],
    outRows
      .filter((row) => row[IDX.trangThai] === 'ung_vien_gop')
      .map((row) => [
        row[IDX.ledgerCode],
        row[IDX.tenBangKe],
        row[IDX.dvtBangKe],
        row[IDX.ungVienGop],
        row[IDX.lyDo],
      ]),
  );
  writeCsv(
    join(REVIEW_DIR, 'c-chung-tu-hop-dong.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'quy_tac'],
    review.contract,
  );
  writeCsv(
    join(REVIEW_DIR, 'd-ten-lech.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'ten_danh_muc', 'do_tuong_dong', 'kieu_lech'],
    nameMismatchList.map((item) => [
      item.ledgerCode,
      item.tenBangKe,
      item.tenDanhMuc,
      String(item.similarity),
      item.kind,
    ]),
  );
  writeCsv(
    join(REVIEW_DIR, 'e-vat-tu-thap-phan.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'catalog_code', 'trang_thai', 'quantity_type'],
    review.decimal,
  );
  writeCsv(
    join(REVIEW_DIR, 'f-thiet-bi-ban-thang.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'ly_do'],
    review.directSale,
  );
  writeCsv(
    join(REVIEW_DIR, 'g-dvt-xung-dot.csv'),
    ['ledger_code', 'ten_vat_tu_bang_ke', 'dvt_candidates', 'ly_do'],
    review.unitConflict,
  );
  writeCsv(
    join(REVIEW_DIR, 'h-doi-chieu-dvt.csv'),
    ['nguon', 'ma', 'ten', 'dvt_nguon', 'dvt_bang_ke', 'trang_thai', 'ghi_chu'],
    crossCheck.rows,
  );

  // --- Va cham ma (BA 2026-12-06): 2 ma so khac nhau chuan hoa ve cung 1 ma ---
  const collisions = findCodeCollisions(
    rows.map((row) => ({ ledgerCode: get(row, 'ledger_code'), ten: get(row, 'ten_vat_tu_bang_ke') })),
  );
  writeCsvBom(
    join(REVIEW_DIR, 'k-va-cham-ma.csv'),
    ['ma_chuan_hoa', 'ma_so_goc', 'ten_vat_tu', 'so_dong_so', 'trang_thai', 'ghi_chu'],
    collisions.flatMap((collision) =>
      collision.rawCodes.map((rawCode, position) => {
        const ledgerRow = rows.find((row) => get(row, 'ledger_code') === rawCode);
        return [
          collision.normalizedCode,
          rawCode,
          collision.names[position] ?? '',
          String(collision.rawCodes.length),
          ledgerRow ? get(ledgerRow, 'trang_thai') : '',
          'Hai ma so khac nhau chuan hoa ve cung ma - BA xac nhan co cung vat tu khong',
        ];
      }),
    ),
  );
  console.log(`\nVa cham ma: ${collisions.length} nhom (${collisions.reduce((sum, c) => sum + c.rawCodes.length, 0)} dong)`);
  for (const collision of collisions.slice(0, 10)) {
    console.log(`  ${collision.normalizedCode}: ${collision.rawCodes.join(' | ')}`);
  }

  // --- De xuat ma moi (BA duyet, KHONG ghi DB) ---
  const proposals = buildNewMaterialProposals(review.newMaterials);
  const proposalRows = proposals.map((item) => [
    String(item.priority),
    item.proposedCode,
    item.name,
    item.unit,
    item.suggestedGroup,
    item.sourceCodes.join(' | '),
    String(item.sourceRowCount),
    String(item.closingStock),
    String(item.actualCount),
    item.inThreshold180 ? 'co' : 'khong',
    item.inDecimal20 ? 'co' : 'khong',
    item.reason,
    '', // trang_thai — BA dien "da_duyet" / "bo_qua"
  ]);
  const proposalCsv = join(REVIEW_DIR, 'i-de-xuat-ma-moi.csv');
  writeCsvBom(proposalCsv, NEW_MATERIAL_COLUMNS, proposalRows);
  const proposalXlsx = join(REVIEW_DIR, 'i-de-xuat-ma-moi.xlsx');
  writeProposalXlsx(proposalXlsx, 'De xuat ma moi', NEW_MATERIAL_COLUMNS, proposalRows);
  console.log(`\nDe xuat ma moi: ${proposals.length} ma (nhom 1: ${proposals.filter((p) => p.priority === 1).length}, nhom 2: ${proposals.filter((p) => p.priority === 2).length})`);
  console.log(`  CSV : ${proposalCsv}`);
  console.log(`  XLSX: ${proposalXlsx}`);

  // --- Alias: ten so -> ten danh muc chuan (khong sua ten) ---
  const aliasCsv = join(REVIEW_DIR, 'j-alias-ten-so.csv');
  writeAliasCsv(aliasCsv, review.aliases);
  console.log(`Alias (ten so -> ten chuan): ${review.aliases.length} dong`);

  // --- Bao cao ---
  console.log('\n=== BAO CAO BUOC A ===');
  console.log(`Tong dong:            ${stats.total}`);
  console.log('Theo trang_thai:');
  for (const [status, count] of Object.entries(stats.byStatus).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${status.padEnd(22)} ${count}`);
  }
  console.log(`Anh xa tu dong:       ${stats.autoMapped}`);
  console.log(`Ma thap phan khop:    ${stats.decimalMatched}`);
  console.log(`Ma thap phan chua:    ${stats.decimalUnmatched}`);
  console.log(`Ung vien gop:         ${stats.mergeCandidates}`);
  console.log(`ĐVT tu bang ke:       ${stats.unitsResolved}/${stats.total}`);
  console.log(`ĐVT xung dot:         ${stats.unitConflicts}`);
  console.log('\n--- DOI CHIEU ĐVT ---');
  console.log(
    `Nguong canh bao (${crossCheck.threshold.total}): khop ${crossCheck.threshold.matched}, lech ${crossCheck.threshold.mismatch}, thieu ${crossCheck.threshold.missing}`,
  );
  console.log(
    `Thap phan (${crossCheck.decimal.total}): khop ${crossCheck.decimal.matched}, lech ${crossCheck.decimal.mismatch}, thieu ${crossCheck.decimal.missing}`,
  );
  console.log(`\nDanh sach ra soat tai ${REVIEW_DIR}`);
}

/**
 * Doi chieu ĐVT giua file BA va bang ke.
 *
 * - `matched` : cung ma, cung ĐVT (sau chuan hoa).
 * - `mismatch`: cung ma, KHAC ĐVT -> can BA xac nhan.
 * - `missing` : ma co trong file BA nhung khong co trong bang ke.
 */
interface CrossCheckSource {
  total: number;
  matched: number;
  mismatch: number;
  missing: number;
}

interface CrossCheckResult {
  threshold: CrossCheckSource;
  decimal: CrossCheckSource;
  rows: string[][];
}

function runUnitCrossCheck(dataDir: string, units: UnitLookup): CrossCheckResult {
  const rows: string[][] = [];

  const check = (
    source: string,
    items: Array<{ code: string; name: string; unit: string }>,
  ): CrossCheckSource => {
    const result: CrossCheckSource = { total: items.length, matched: 0, mismatch: 0, missing: 0 };
    for (const item of items) {
      const key = codeKey(item.code);
      const unitSet = units.byCode.get(key);
      const sourceUnit = normalizeUnit(item.unit);

      if (!unitSet) {
        result.missing += 1;
        rows.push([
          source,
          item.code,
          item.name,
          sourceUnit,
          '',
          'thieu_bang_ke',
          'Ma khong co trong bang ke',
        ]);
        continue;
      }

      const ledgerUnits = [...unitSet].sort();
      if (unitSet.size > 1) {
        result.mismatch += 1;
        rows.push([
          source,
          item.code,
          item.name,
          sourceUnit,
          ledgerUnits.join(' | '),
          'xung_dot',
          'Bang ke co nhieu ĐVT',
        ]);
        continue;
      }

      const ledgerUnit = ledgerUnits[0];
      if (!sourceUnit) {
        result.matched += 1;
        rows.push([source, item.code, item.name, '', ledgerUnit, 'khong_co_dvt_nguon', 'File BA khong ghi ĐVT']);
        continue;
      }
      if (sourceUnit === ledgerUnit) {
        result.matched += 1;
        rows.push([source, item.code, item.name, sourceUnit, ledgerUnit, 'khop', '']);
      } else {
        result.mismatch += 1;
        rows.push([
          source,
          item.code,
          item.name,
          sourceUnit,
          ledgerUnit,
          'lech',
          'ĐVT file BA khac bang ke',
        ]);
      }
    }
    return result;
  };

  let thresholdItems: ThresholdRow[] = [];
  let decimalItems: DecimalRow[] = [];
  try {
    thresholdItems = loadThresholdRows(dataDir);
  } catch (error) {
    console.warn('[CANH BAO] Khong doc duoc file nguong canh bao:', (error as Error).message);
  }
  try {
    decimalItems = loadDecimalRows(dataDir);
  } catch (error) {
    console.warn('[CANH BAO] Khong doc duoc file vat tu thap phan:', (error as Error).message);
  }

  return {
    threshold: check('nguong_canh_bao', thresholdItems),
    decimal: check('vat_tu_thap_phan', decimalItems),
    rows,
  };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
