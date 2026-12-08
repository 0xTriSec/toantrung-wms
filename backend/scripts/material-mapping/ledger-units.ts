/**
 * Doc don vi do (ĐVT) cho ma vat tu tu file bang ke cua BA.
 *
 * `qa/data/mapping-proposal.csv` KHONG co cot ĐVT. Nhung BA yeu cau quy tac
 * R6 "cung ten chuan hoa **va cung ĐVT**" — nen can tra nguon ĐVT tu file bang ke
 * goc (cot "ĐVT").
 *
 * File nguon: `BẢNG KÊ NHẬP.xlsx` + `BẢNG KÊ XUẤT.xlsx`
 * (xem `scripts/data-import/excel-reader.ts` — `SOURCE_FILES`).
 *
 * CHI DOC. Khong ghi gi.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { normalizeText, normalizeUnit, normalizeUnitCode } from './normalize';

export { normalizeUnit, normalizeUnitCode } from './normalize';

/**
 * Thu muc du lieu BA mac dinh — thu muc CHA của BA.
 *
 * Ghi de bang bien moi truong `BA_DATA_DIR` hoac tham so `--data-dir`.
 * Tho muc nay chua `Vat_tu_thap_phan.xlsx`, `Nguong_canh_bao_nhap_kho.xlsx`
 * va thu muc `data/` chua bang ke.
 */
export const DEFAULT_BA_DATA_DIR = 'E:/UTH-2026/HKDN/DSCV';

/** Ten file bang ke trong thu muc du lieu BA. */
export const LEDGER_FILES = ['BẢNG KÊ NHẬP.xlsx', 'BẢNG KÊ XUẤT.xlsx'];

/**
 * Thu muc chua file bang ke.
 *
 * Mac dinh la `<dataDir>/data`. Neu `dataDir` da tro thang vao thu muc chua
 * bang ke thi dung luon `dataDir` (khong them `data` vao).
 */
export function resolveLedgerDir(dataDir: string = DEFAULT_BA_DATA_DIR): string {
  return LEDGER_FILES.some((file) => existsSync(join(dataDir, file)))
    ? dataDir
    : join(dataDir, 'data');
}

/**
 * Chu hoa ten vat tu de so sanh (R6).
 *
 * Bo dau, bo moi ky tu dac biet, cat khoang trang thua. Nhu vay
 * "Bàn phím , chuột không dây" va "Bàn phím + Chuột không dây" trung nhau.
 */
export function normalizeName(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/**
 * Ket qua doc ĐVT tu bang ke.
 */
export interface UnitLookup {
  /** Ma chuan hoa -> tap ĐVT chuan hoa gap duoc. */
  byCode: Map<string, Set<string>>;
  /** Ma chuan hoa -> gia tri ĐVT goc (chua chuan hoa), lay theo lan gap dau tien. */
  rawByCode: Map<string, string>;
  /** Ma co tu 2 ĐVT khac nhau sau chuan hoa — can BA xac nhan. */
  conflicting: Array<{ code: string; units: string[]; raw: string[] }>;
  /** So ma da doc duoc. */
  total: number;
}

/**
 * Doc ĐVT theo ma vat tu tu 2 file bang ke.
 *
 * Gom TAT CA gia tri ĐVT cho mot ma (khong chi gia tri gap dau tien). Ma nao
 * co 2 ĐVT khac nhau sau chuan hoa -> dua vao `conflicting` de BA xac nhan.
 */
export function loadUnitsFromLedgers(dataDir: string = DEFAULT_BA_DATA_DIR): UnitLookup {
  const byCode = new Map<string, Set<string>>();
  const rawByCode = new Map<string, string>();

  for (const file of LEDGER_FILES) {
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.readFile(join(dataDir, file), { cellDates: false, dense: true });
    } catch {
      continue; // File BA khong co san -> bo qua, dung du lieu CSV.
    }

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        blankrows: false,
        defval: '',
        raw: false,
      });
      if (!rows.length) continue;

      // Tim dong tieu de bang noi dung cot (khong dua vao vi tri).
      let headerIndex = -1;
      for (let i = 0; i < Math.min(rows.length, 20); i += 1) {
        const header = (rows[i] ?? []).map((cell) => normalizeText(cell).toLowerCase());
        const hasCode = header.some((cell) => cell.includes('mã vt'));
        const hasUnit = header.some((cell) => cell.includes('đvt') || cell.includes('dvt'));
        if (hasCode && hasUnit) {
          headerIndex = i;
          break;
        }
      }
      if (headerIndex < 0) continue;

      const header = (rows[headerIndex] ?? []).map((cell) => normalizeText(cell).toLowerCase());
      const findCol = (needles: string[], fallback: number): number => {
        for (const needle of needles) {
          const index = header.findIndex((label) => label.includes(needle));
          if (index >= 0) return index;
        }
        return fallback;
      };
      // 'đvt' phai kiem tra truoc 'mã vt' de tranh trung cot.
      const colUnit = findCol(['đvt', 'dvt'], 5);
      const colCode = findCol(['mã vt'], defaultCodeCol(header));

      for (let r = headerIndex + 1; r < rows.length; r += 1) {
        const row = rows[r] ?? [];
        const code = normalizeUnitCode(row[colCode]);
        const rawUnit = normalizeText(row[colUnit]);
        const unit = normalizeUnit(rawUnit);
        if (!code || !unit) continue;
        if (!byCode.has(code)) byCode.set(code, new Set<string>());
        byCode.get(code)!.add(unit);
        if (!rawByCode.has(code)) rawByCode.set(code, rawUnit);
      }
    }
  }

  const conflicting: UnitLookup['conflicting'] = [];
  byCode.forEach((units, code) => {
    if (units.size > 1) {
      conflicting.push({
        code,
        units: [...units].sort(),
        raw: [...units].map((unit) => rawByCode.get(code) ?? unit),
      });
    }
  });

  return { byCode, rawByCode, conflicting, total: byCode.size };
}

/** Cot "Mã Vt" mac dinh: bang ke nhap = 2, bang ke xuat = 3. */
function defaultCodeCol(header: string[]): number {
  const index = header.findIndex((label) => label.includes('diễn giải'));
  return index >= 0 ? index + 1 : 2;
}

/**
 * Lay ĐVT cua mot ma.
 *
 * Tra ve `undefined` khi ma khong co trong bang ke, hoac khi ma co > 1 ĐVT
 * (khong duoc chon "gia tri gap dau tien" — phai BA xac nhan).
 */
export function unitFor(lookup: UnitLookup, code: unknown): string | undefined {
  const key = normalizeUnitCode(code);
  const units = lookup.byCode.get(key);
  if (!units || units.size !== 1) return undefined;
  return [...units][0];
}
