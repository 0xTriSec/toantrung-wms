/**
 * Sinh file DE XUAT MA VAT TU MOI cho BA duyet (khong ghi DB).
 *
 * BA 2026-12-06:
 * - "424 can_ba_dien: khong tu tao. Sinh file de xuat ma moi
 *   (ma = ma so chuan hoa, ten va DVT tu bang ke, nhom goi y) cho BA duyet."
 * - "Nhom 1 (ton > 0 hoac co trong 180 ma nguong hoac 20 ma thap phan) duyet truoc,
 *   nhom 2 sau."
 * - "Xuat .xlsx co bo loc, cot trang_thai de BA dien da_duyet/bo_qua;
 *   CSV phai co BOM UTF-8."
 *
 * CHI DOC. Khong ghi gi vao database.
 */
import { writeFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { normalizeText, normalizeUnit, normalizeUnitCode } from './normalize';

/** Cot cua file de xuat ma moi. */
export const NEW_MATERIAL_COLUMNS = [
  'nhom_uu_tien',
  'de_xuat_ma_moi',
  'ten_vat_tu',
  'dvt',
  'nhom_goi_y',
  'ma_so_goc',
  'so_dong_so',
  'ton_cuoi',
  'thuc_kiem',
  'co_trong_180_nguong',
  'co_trong_20_thap_phan',
  'ly_do',
  'trang_thai',
];

/** Mot dong de xuat ma moi. */
export interface NewMaterialProposal {
  /** 1 = duyet truoc, 2 = duyet sau. */
  priority: 1 | 2;
  /** Ma de xuat (da chuan hoa). */
  proposedCode: string;
  name: string;
  unit: string;
  /** Nhom goi y (VD: `VT020 – Alu`, `Bộ XỬ LÝ`). */
  suggestedGroup: string;
  /** Ma so goc cua dong trong bang ke. */
  sourceCodes: string[];
  /** So dong so co ma nay. */
  sourceRowCount: number;
  closingStock: number;
  actualCount: number;
  inThreshold180: boolean;
  inDecimal20: boolean;
  reason: string;
}

/**
 * Gom cac dong `can_ba_dien` thanh de xuat ma moi theo ma so chuan hoa.
 *
 * Gop theo ma -> BA duyet 1 ma moi thay cho N dong so.
 */
export function buildNewMaterialProposals(rows: NewMaterialProposal[]): NewMaterialProposal[] {
  const byCode = new Map<string, NewMaterialProposal>();
  for (const row of rows) {
    const key = normalizeUnitCode(row.proposedCode);
    const existing = byCode.get(key);
    if (!existing) {
      byCode.set(key, { ...row, sourceCodes: [...row.sourceCodes] });
      continue;
    }
    // Gop them ma so goc.
    for (const code of row.sourceCodes) {
      if (!existing.sourceCodes.includes(code)) existing.sourceCodes.push(code);
    }
    existing.sourceRowCount += row.sourceRowCount;
    existing.closingStock += row.closingStock;
    existing.actualCount += row.actualCount;
    existing.inThreshold180 = existing.inThreshold180 || row.inThreshold180;
    existing.inDecimal20 = existing.inDecimal20 || row.inDecimal20;
    // Nhom 1 uu tien hon.
    if (row.priority === 1) existing.priority = 1;
    if (!existing.unit && row.unit) existing.unit = row.unit;
    if (!existing.suggestedGroup && row.suggestedGroup) existing.suggestedGroup = row.suggestedGroup;
  }
  return [...byCode.values()].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (b.closingStock !== a.closingStock) return b.closingStock - a.closingStock;
    return a.proposedCode.localeCompare(b.proposedCode);
  });
}

/**
 * Ghi file CSV (BOM UTF-8 de Excel mo dung dau co dau tieng Viet).
 */
export function writeCsvBom(path: string, header: string[], rows: string[][]): void {
  const escape = (value: string): string => {
    const text = value ?? '';
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))];
  writeFileSync(path, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

/**
 * Ghi file .xlsx voi bo loc (auto-filter) va freeze dong tieu de.
 *
 * Cot `trang_thai` de BA dien `da_duyet` / `bo_qua`.
 */
export function writeProposalXlsx(
  path: string,
  sheetName: string,
  header: string[],
  rows: string[][],
): void {
  const workbook = XLSX.utils.book_new();

  // Sheet du lieu chinh — co auto-filter + freeze header.
  const dataSheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
  const lastCol = XLSX.utils.encode_col(Math.max(header.length - 1, 0));
  const lastRow = rows.length + 1;
  dataSheet['!autofilter'] = { ref: `A1:${lastCol}${lastRow}` };
  dataSheet['!cols'] = header.map((name, index) => ({
    wch: index === 1 ? 22 : index === 2 ? 38 : index === 11 ? 40 : 18,
  }));
  dataSheet['!freeze'] = { xSplit: '0', ySplit: '1' };
  XLSX.utils.book_append_sheet(workbook, dataSheet, sheetName);

  // Sheet huong dan — BA doc de biet quy trinh.
  const guide = [
    ['HUONG DAN SU DUNG FILE DE XUAT MA VAT TU MOI'],
    [],
    ['Muc dich', 'De xuat ma moi cho cac dong so CHUA co ma trong danh muc chuan. KHONG da ghi vao DB.'],
    ['Cot \"trang_thai\"', 'BA dien: da_duyet (dong y dung ma) hoac bo_qua (khong tao ma).'],
    ['Cot \"nhom_uu_tien\"', '1 = duyet truoc (co ton > 0 hoac thuoc 180 ma nguong / 20 ma thap phan); 2 = duyet sau.'],
    ['Cot \"de_xuat_ma_moi\"', 'Ma de xuat = ma so trong bang ke DA CHUAN HOA (bo dau, bo dau gach, viet hoa).'],
    ['Cot \"nhom_goi_y\"', 'Nhom goi y de BA gan nhanh khi tao ma moi trong he thong.'],
    ['Cot \"ma_so_goc\"', 'Cac ma so trong bang ke se duoc thay bang ma moi.'],
    [],
    ['LUU Y', 'Chi \"da_duyet\" moi duoc nap vao DB. KHONG tu gop ma (xem b-ung-vien-gop.csv).'],
  ];
  const guideSheet = XLSX.utils.aoa_to_sheet(guide);
  guideSheet['!cols'] = [{ wch: 22 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(workbook, guideSheet, 'Huong dan');

  XLSX.writeFile(workbook, path);
}

/**
 * Sinh danh sach ALIAS (ten so -> ten danh muc chuan).
 *
 * BA 2026-12-06: "ten_lech: khong sua ten; giu ten danh muc chuan, ten so lam alias."
 */
export interface AliasRow {
  /** Ma vat tu chuan. */
  catalogCode: string;
  /** Ten chuan trong danh muc. */
  catalogName: string;
  /** Ten trong so (biet danh). */
  aliasName: string;
  /** Ma so cua dong trong bang ke. */
  ledgerCode: string;
  kind: string;
}

export function writeAliasCsv(path: string, rows: AliasRow[]): void {
  writeCsvBom(
    path,
    ['ma_vat_tu_chuan', 'ten_danh_muc_chuan', 'ten_so_biet_danh', 'ma_so_goc', 'kieu_lech'],
    rows.map((row) => [
      row.catalogCode,
      row.catalogName,
      row.aliasName,
      row.ledgerCode,
      row.kind,
    ]),
  );
}

/** Chu hoa ten de so sanh khi gom alias. */
export function aliasKey(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export { normalizeUnit };
