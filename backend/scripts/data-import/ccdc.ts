/**
 * Doi soat CCDC cho baseline dot 2 (Q5 da chot).
 *
 * File goc: PHAN_LOAI_CCDC_THEO_MAU_KIEM_KHO_24.09.xlsx, 3 sheet.
 * - 'Kho cty' + 'Kho thu hoi': danh sach ma CCDC theo nhom.
 * - 'DE XUAT': tieu chi + de xuat xu ly (khong phai du lieu ma).
 *
 * Chi doc, khong ghi DB. Dung cho dry-run audit va bao cao baseline.
 */
import * as XLSX from 'xlsx';
import { normalizeMaterialCode, normalizeQuantity, normalizeText } from './excel-reader';

export interface CcdcRow {
  /** Dong Excel goc (1-based). */
  excelRow: number;
  /** Sheet goc: 'Kho cty' | 'Kho thu hoi'. */
  sheet: string;
  /** Nhom phan loai (dong tieu de nhom trong file). */
  group: string;
  materialCode: string;
  materialName: string;
  unit: string;
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
  physicalCount: string;
  variance: string;
  /** Kho suy ra tu sheet: Kho cty -> KCTY, Kho thu hoi -> THUHOI. */
  warehouseCode: string;
}

export interface CcdcSummary {
  totalRows: number;
  distinctCodes: number;
  groups: number;
  inCatalog: number;
  inStocktake: number;
  inLedger: number;
  /** Ma CCDC co trong bien ban kiem kho 24/09. */
  overlapStocktake: string[];
  /** Ma CCDC khong co trong bien ban kiem kho (cho dot kiem ke CCDC rieng). */
  missingInStocktake: string[];
}

function warehouseOfSheet(sheetName: string): string {
  return /thu hồi/i.test(sheetName) ? 'THUHOI' : 'KCTY';
}

function findHeaderIndex(rows: unknown[][]): number {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const header = (rows[i] ?? []).map((cell) => normalizeText(cell).toLowerCase());
    if (header.some((cell) => cell.includes('mã vt')) && header.some((cell) => cell.includes('tồn'))) {
      return i;
    }
  }
  return -1;
}

function colOf(header: string[], needles: string[], fallback: number): number {
  for (const needle of needles) {
    const index = header.findIndex((label) => label.includes(needle));
    if (index >= 0) return index;
  }
  return fallback;
}

/**
 * Doc danh sach CCDC tu 2 sheet du lieu ('Kho cty', 'Kho thu hoi').
 * Bo qua sheet 'DE XUAT' vi chi chua tieu chi van ban.
 */
export function readCcdc(path: string): CcdcRow[] {
  const workbook = XLSX.readFile(path, { cellDates: false, dense: true });
  const rows: CcdcRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    if (/đề xuất/i.test(normalizeText(sheetName))) continue;
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const raw: unknown[][] = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      blankrows: false,
      defval: null,
      raw: true,
    });
    const headerIndex = findHeaderIndex(raw);
    if (headerIndex < 0) continue;
    const header = (raw[headerIndex] ?? []).map((cell) => normalizeText(cell).toLowerCase());
    // Thu hoi thieu cot Ma lo nen vi tri cot lech 1 so voi Kho cty -> do theo ten cot.
    const colCode = colOf(header, ['mã vt'], 2);
    const colName = colOf(header, ['tên vt'], colCode + 1);
    const colUnit = colOf(header, ['đvt', 'don vi'], colCode + 2);
    const colOpening = colOf(header, ['tồn đầu'], colCode + 3);
    const colInbound = colOf(header, ['sl nhập'], colCode + 4);
    const colOutbound = colOf(header, ['sl xuất'], colCode + 5);
    const colClosing = colOf(header, ['tồn cuối'], colCode + 6);
    const colCounted = colOf(header, ['thực kiểm'], colCode + 7);
    const colVariance = colOf(header, ['chênh lệch'], colCode + 8);

    let group = '';
    for (let r = headerIndex + 1; r < raw.length; r += 1) {
      const row = raw[r] ?? [];
      const code = normalizeMaterialCode(row[colCode]);
      if (!code) {
        const title = normalizeText(row[0] ?? row[1] ?? '');
        if (title && title.length > 5) group = title;
        continue;
      }
      rows.push({
        excelRow: r + 1,
        sheet: sheetName,
        group,
        materialCode: code,
        materialName: normalizeText(row[colName]),
        unit: normalizeText(row[colUnit]),
        opening: normalizeQuantity(row[colOpening]),
        inbound: normalizeQuantity(row[colInbound]),
        outbound: normalizeQuantity(row[colOutbound]),
        closing: normalizeQuantity(row[colClosing]),
        physicalCount: normalizeQuantity(row[colCounted]),
        variance: normalizeQuantity(row[colVariance]),
        warehouseCode: warehouseOfSheet(sheetName),
      });
    }
  }

  return rows;
}

/**
 * Doi soat CCDC voi danh muc + bien ban kiem kho + bang ke.
 * Q5 da chot: ton dau CCDC = 0, cho dot kiem ke CCDC rieng (showroom, to dien, van phong).
 */
export function summarizeCcdc(
  rows: CcdcRow[],
  catalogCodes: Set<string>,
  stocktakeCodes: Set<string>,
  ledgerCodes: Set<string>,
): CcdcSummary {
  const distinct = new Set(rows.map((row) => row.materialCode));
  const groups = new Set(rows.map((row) => row.group).filter((group) => group.length > 0));
  const overlapStocktake: string[] = [];
  const missingInStocktake: string[] = [];
  let inCatalog = 0;
  let inStocktake = 0;
  let inLedger = 0;
  for (const code of distinct) {
    if (catalogCodes.has(code)) inCatalog += 1;
    if (stocktakeCodes.has(code)) {
      inStocktake += 1;
      overlapStocktake.push(code);
    } else {
      missingInStocktake.push(code);
    }
    if (ledgerCodes.has(code)) inLedger += 1;
  }
  overlapStocktake.sort();
  missingInStocktake.sort();
  return {
    totalRows: rows.length,
    distinctCodes: distinct.size,
    groups: groups.size,
    inCatalog,
    inStocktake,
    inLedger,
    overlapStocktake,
    missingInStocktake,
  };
}
