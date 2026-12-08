/**
 * Anh xa ma vat tu va kiem tra du lieu truoc khi ghi so.
 *
 * Quyet dinh BA da dung:
 * - A1: BA lap bang anh xa; chi map ma co phat sinh; uu tien 156 ma kiem kho.
 * - A2: Giu 287 ma cu, danh dau "chua su dung".
 * - A3: Ton dau = movement OPENING_BALANCE ngay 2026-01-01.
 * - C1: sourceId = {IN|OUT}:{yyyy-MM-dd}:{doc_no}.
 * - C4: sourceLineKey = {sheet}:{excel_row}.
 * - E3: Tam hoan N_G612C_1 cho den khi ke toan kho xac nhan.
 */
import { readFileSync } from 'node:fs';
import { normalizeMaterialCode, normalizeText } from './excel-reader';

export type MappingStatus =
  | 'NORMALIZED'
  | 'LEGACY_PREFIX'
  | 'UNMATCHED'
  | 'CONTRACT_LIKE_CODE'
  | 'MISSING_MATERIAL_CODE'
  | 'HELD_PENDING_CONFIRMATION'
  | 'LOW_CONFIDENCE_MATCH'
  /**
   * H1 (BA 2026-12-07): dong co so luong thap phan o vat tu `INTEGER`.
   *
   * Dong bi loai RIENG (khong lam hong ca file) — cac dong khac trong cung
   * phieu van duoc ghi binh thuong.
   */
  | 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL';

/** Ma CCDC BA tam hoan cho den khi ke toan kho xac nhan (quyet dinh E3). */
export const HELD_CODES = new Set<string>(['N_G612C_1']);

/**
 * Kho KHOTP chua ma hop dong va ma bao gia.
 * Khong phai ma vat tu nen khong the import truc tiep.
 */
const CONTRACT_LIKE_PATTERN = /\//;

/** Ma vat tu trong bao cao kiem kho co tien to N_/R_ ke ca khi khong co hau to _1.._5. */
const LEGACY_PREFIX_PATTERN = /^[NR]_[A-Z0-9]+_\d$/;
/** Ma kho theo du an dang tran: N_A35 -> A35 (khong co hau to so). */
const LEGACY_BARE_PREFIX_PATTERN = /^[NR]_[A-Z0-9]+$/;

export interface MappingRow {
  /** Ma vat tu trong he thong (do BA dien). */
  mauHeThong: string;
  /** Ma goc trong bang ke Excel. */
  mauGoc: string;
  tenVatTu: string;
  kho: string;
  loaiTon: string;
  isCcdc: string;
  ghiChu: string;
  phienBan: string;
  nguoiCapNhat: string;
  ngayCapNhat: string;
}

export interface MappingTable {
  /** Mau goc chuan hoa -> mau he thong. */
  bySourceCode: Map<string, string>;
  /** Mau goc chuan hoa -> hang mapping. */
  rows: Map<string, MappingRow>;
  /** So hang co BA dien mau he thong. */
  filled: number;
  /** So hang rong. */
  empty: number;
}

/**
 * Doc file CSV bang anh xa do BA dien.
 * File co the co BOM va dau phay truoc cot dau tien.
 */
/**
 * Doc file CSV bang anh xa do BA dien.
 *
 * Ho tro ca hai dinh dang cot:
 *
 * - Dinh dang hien tai cua bao cao sinh boi qa/generate-mapping-table.py:
 *   `ledger_code` (ma goc trong bang ke), `catalog_code` (ma vat tu trong he
 *   thong — BA dien), `ten_vat_tu_bang_ke`, `can_map`, `note`.
 * - Dinh dang mo rong theo thiet ke (docs/02-design/data-import-design.md muc 4.4):
 *   `mau_goc`, `mau_he_thong`, `ten_vat_tu`, `kho`, `loai_ton`,
 *   `is_ccdc`, `ghi_chu`, `phien_ban`, `nguoi_cap_nhat`, `ngay_cap_nhat`.
 *
 * File co the co BOM. Cac cot duoc nhan dien theo ten, nen thu tu cot khong
 * quan trong.
 */
export function readMappingTable(path: string): MappingTable {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (!lines.length) {
    return { bySourceCode: new Map(), rows: new Map(), filled: 0, empty: 0 };
  }

  const header = splitCsvLine(lines[0]).map((cell) => normalizeText(cell).toLowerCase());
  const indexOf = (...needles: string[]): number => {
    for (const needle of needles) {
      const index = header.findIndex((cell) => cell.includes(needle));
      if (index >= 0) return index;
    }
    return -1;
  };

  const colTarget = indexOf('mau_he_thong', 'mã hệ thống', 'catalog_code', 'he thong');
  const colSource = indexOf('mau_goc', 'mã gốc', 'ledger_code', 'ma goc');
  const colName = indexOf('ten_vat_tu', 'tên vật tư');
  const colWarehouse = indexOf('kho');
  const colStockType = indexOf('loai_ton', 'loại tồn');
  const colCcdc = indexOf('is_ccdc', 'ccdc');
  const colNote = indexOf('ghi_chu', 'ghi chú', 'note');
  const colVersion = indexOf('phien_ban', 'phiên bản');
  const colEditor = indexOf('nguoi_cap_nhat', 'người cập nhật');
  const colEditedAt = indexOf('ngay_cap_nhat', 'ngày cập nhật');

  const bySourceCode = new Map<string, string>();
  const rows = new Map<string, MappingRow>();
  let filled = 0;
  let empty = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const sourceCode = normalizeMaterialCode(cells[colSource >= 0 ? colSource : 0]);
    if (!sourceCode) continue;

    const target = normalizeMaterialCode(cells[colTarget >= 0 ? colTarget : 1]);
    const row: MappingRow = {
      mauHeThong: target,
      mauGoc: sourceCode,
      tenVatTu: normalizeText(cells[colName >= 0 ? colName : 2]),
      kho: normalizeText(cells[colWarehouse >= 0 ? colWarehouse : 3]).toUpperCase(),
      loaiTon: normalizeText(cells[colStockType >= 0 ? colStockType : 4]).toUpperCase(),
      isCcdc: normalizeText(cells[colCcdc >= 0 ? colCcdc : 5]).toUpperCase(),
      ghiChu: normalizeText(cells[colNote >= 0 ? colNote : 6]),
      phienBan: normalizeText(cells[colVersion >= 0 ? colVersion : 7]),
      nguoiCapNhat: normalizeText(cells[colEditor >= 0 ? colEditor : 8]),
      ngayCapNhat: normalizeText(cells[colEditedAt >= 0 ? colEditedAt : 9]),
    };

    rows.set(sourceCode, row);
    if (target) {
      bySourceCode.set(sourceCode, target);
      filled += 1;
    } else {
      empty += 1;
    }
  }

  return { bySourceCode, rows, filled, empty };
}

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

export interface ResolveInput {
  materialCode: string;
  warehouseCode: string;
}

export interface ResolveResult {
  /** Ma vat tu he thong sau khi anh xa; rong neu khong tim thay. */
  targetCode: string;
  status: MappingStatus;
  /** Ghi chu them cho bao cao. */
  note: string;
}

/**
 * Phan giai ma vat tu cua bang ke thanh ma he thong.
 *
 * Thu tu uu tien:
 * 1. Ma dang cho: dung ma goc.
 * 2. Ma trong bang anh xa cua BA.
 * 3. Ma co tien to N_/R_: bo tien to (gi ca truong hop co va khong co hau to _1.._5).
 */
export function resolveMaterial(
  input: ResolveInput,
  mapping: MappingTable,
  catalogCodes: Set<string>,
): ResolveResult {
  const code = normalizeMaterialCode(input.materialCode);

  if (!code) {
    return { targetCode: '', status: 'MISSING_MATERIAL_CODE', note: 'Thieu ma vat tu' };
  }

  if (HELD_CODES.has(code)) {
    return {
      targetCode: '',
      status: 'HELD_PENDING_CONFIRMATION',
      note: 'Ma tam hoan cho den khi ke toan kho xac nhan (E3)',
    };
  }

  // Ma dang cho: dung chinh no.
  if (catalogCodes.has(code)) {
    return { targetCode: code, status: 'NORMALIZED', note: '' };
  }

  // Ma da duoc BA anh xa.
  const mapped = mapping.bySourceCode.get(code);
  if (mapped) {
    return { targetCode: mapped, status: 'NORMALIZED', note: '' };
  }

  // Ma hop dong / ma bao gia o kho KHOTP: khong phai ma vat tu.
  if (CONTRACT_LIKE_PATTERN.test(code)) {
    return {
      targetCode: '',
      status: 'CONTRACT_LIKE_CODE',
      note: 'Ma dang so hop dong hoac so bao gia',
    };
  }

  // Ma kho theo du an: N_A35_1 -> A35. Ma kiem kho co the khong co hau to so (N_A35 -> A35).
  if (LEGACY_PREFIX_PATTERN.test(code)) {
    const stripped = code.slice(2, -2);
    if (catalogCodes.has(stripped)) {
      return { targetCode: stripped, status: 'LEGACY_PREFIX', note: '' };
    }
    const strippedMapped = mapping.bySourceCode.get(stripped);
    if (strippedMapped) {
      return { targetCode: strippedMapped, status: 'LEGACY_PREFIX', note: '' };
    }
  }
  if (LEGACY_BARE_PREFIX_PATTERN.test(code)) {
    const stripped = code.slice(2);
    if (catalogCodes.has(stripped)) {
      return { targetCode: stripped, status: 'LEGACY_PREFIX', note: '' };
    }
    const strippedMapped = mapping.bySourceCode.get(stripped);
    if (strippedMapped) {
      return { targetCode: strippedMapped, status: 'LEGACY_PREFIX', note: '' };
    }
  }

  return { targetCode: '', status: 'UNMATCHED', note: 'Khong tim thay ma vat tu' };
}

/**
 * H1 (BA 2026-12-07): so luong co phan le tren vat tu `INTEGER` -> loai DONG do.
 *
 * Vì sao loại ở tầng KẾ HOẠCH chứ không để tầng ghi sổ báo lỗi:
 *   Mỗi voucher trong import là MỘT transaction riêng. Nếu để tầng ghi sổ
 *   ném lỗi thì CẢ voucher bị rollback — mất luôn các dòng hợp lệ khác trong
 *   cùng phiếu. Loại ở tầng kế hoạch giúp:
 *     - dòng lỗi được báo rõ (mã vật tư + số dòng Excel) trong báo cáo,
 *     - các dòng hợp lệ còn lại vẫn được ghi sổ bình thường.
 *
 * @param quantity       số lượng dạng chuỗi (đúng như đọc từ Excel).
 * @param quantityType   `quantity_type` của vật tư trong danh mục hệ thống.
 * @returns `null` nếu hợp lệ; nếu không, trả về lý do để báo cáo.
 */
export function checkFractionalQuantity(
  quantity: string,
  quantityType: string | undefined,
): string | null {
  if ((quantityType ?? 'INTEGER').toUpperCase() !== 'INTEGER') return null;
  const raw = String(quantity ?? '').trim();
  if (!raw) return null;
  // Chỉ xét phần thập phân; dùng chuỗi để khỏi lỗi số thực.
  const dot = raw.indexOf('.');
  if (dot < 0) return null;
  const fraction = raw.slice(dot + 1);
  if (!fraction) return null;
  if (/^0+$/.test(fraction)) return null; // 5.000 van la so nguyen
  return `So luong "${raw}" co phan le nhung vat tu chi nhap/xuat bang so nguyen duong`;
}
