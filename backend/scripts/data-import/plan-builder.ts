/**
 * Lap ke hoach import tu du lieu Excel da chuan hoa.
 *
 * Ke hoach la ket qua thuan tuy: khong truy cap database, khong ghi gi.
 * Che do kho (dry-run) va che do ghi (apply) deu dung chung ke hoach nay,
 * nen ket qua kho luon khop voi ket qua ghi.
 */
import {
  ImportDirection,
  NormalizedVoucher,
  StocktakeRow,
  buildSourceId,
  buildSourceLineKey,
} from './excel-reader';
import {
  MappingTable,
  MappingStatus,
  checkFractionalQuantity,
  resolveMaterial,
} from './mapping';

/** Ngay ton dau theo quyet dinh A3. */
export const OPENING_BALANCE_DATE = '2026-01-01';

/**
 * Loai chung tu trong he thong.
 *
 * `OPENING_BALANCE` va `ADJUSTMENT` la hai loai moi theo quyet dinh A3 va C3.
 * Chung can migration va chu module inventory-core duyet (xem tai lieu
 * docs/02-design/data-import-design.md muc 14).
 */
export const IMPORT_SOURCE_TYPES = {
  inbound: 'INBOUND_VOUCHER',
  outbound: 'OUTBOUND_VOUCHER',
  openingBalance: 'OPENING_BALANCE',
  adjustment: 'ADJUSTMENT',
} as const;

export type ImportSourceType =
  (typeof IMPORT_SOURCE_TYPES)[keyof typeof IMPORT_SOURCE_TYPES];

/** Ngay chot chay that theo Q8 (toan bo 01/01 -> 31/10/2026). 2026-09-24 chi dung de kiem chung doi chieu. */
export const DEFAULT_CUTOFF = '2026-10-31';

/**
 * Loai kho trong DB theo Q4 da chot: KCTY/KHOTP/KHAC/KHOBH la kho vat tu
 * (NORMAL -> MATERIAL), THUHOI la kho thu hoi (RETURNS -> RECOVERED).
 * Cot warehouse_type chi nhan NORMAL/TOOLS/RETURNS.
 */
export function resolveWarehouseType(warehouseCode: string): string {
  return warehouseCode === 'THUHOI' ? 'RETURNS' : 'NORMAL';
}

export interface PlannedLine {
  sourceLineKey: string;
  materialCode: string;
  warehouseCode: string;
  quantity: string;
  excelRow: number;
}

export interface PlannedVoucher {
  direction: ImportDirection;
  sourceType: ImportSourceType;
  sourceId: string;
  docDate: string;
  docNumber: string;
  sheet: string;
  /** Kho cua posting nay. Mot phieu goc co the tach thanh nhieu posting theo kho. */
  warehouseCode: string;
  lines: PlannedLine[];
}

export interface RejectedLine {
  sourceLineKey: string;
  sourceId: string;
  docDate: string;
  warehouseCode: string;
  materialCode: string;
  materialName: string;
  quantity: string;
  status: MappingStatus;
  note: string;
}

export interface ImportPlan {
  vouchers: PlannedVoucher[];
  rejected: RejectedLine[];
  /**
   * Dong ton dau bi loai (ma khong phan giai duoc).
   *
   * Tach rieng khoi `rejected` de bao ton bat bien thong ke
   * `plannedLines + rejectedLines + afterCutoffLines = readLines`: dong ton dau
   * den tu bao cao kiem kho, khong phai tu bang ke, nen khong nam trong
   * `readLines`.
   */
  openingRejected: RejectedLine[];
  /** Voucher bi loai vi chi co dong bi loai. */
  skippedVouchers: number;
  /** Dong bi loi vi giao dich sau ngay cutoff. */
  afterCutoffLines: number;
  /** Dong canh bao khop mo (van ghi nhung co canh bao). */
  lowConfidenceLines: number;
  stats: {
    readLines: number;
    plannedLines: number;
    rejectedLines: number;
    plannedVouchers: number;
    inboundLines: number;
    outboundLines: number;
  };
}

export interface BuildPlanInput {
  inbound: NormalizedVoucher[];
  outbound: NormalizedVoucher[];
  stocktake: StocktakeRow[];
  mapping: MappingTable;
  catalogCodes: Set<string>;
  /**
   * H1 (BA 2026-12-07): `quantity_type` theo ma vat tu trong danh muc he thong.
   *
   * - Map RONG (khong doc duoc DB) -> KHONG loai dong nao -> hanh vi giong
   *   truoc H1 (an toan cho lich su du lieu).
   * - Map CO du lieu -> ma KHONG co trong map coi nhu `INTEGER` (mac dinh an toan).
   *
   * Dung de loai DONG co so luong thap phan o vat tu INTEGER, thay vi de tang
   * ghi so nem loi lam rollback ca voucher.
   */
  quantityTypeByCode?: Map<string, string>;
  cutoff: string;
  /** Kho duoc dung de ghi ton dau (mac dinh KCTY). */
  openingWarehouseCode: string;
  /** Chi doc ma cac dong ton dau khac 0 de lap movement OPENING_BALANCE. */
  includeOpeningBalance: boolean;
}

/**
 * Lap cac posting cho mot danh sach phieu.
 *
 * Mot phieu goc co the co phat sinh o NHIEU kho (do: 127 phieu xuat). Vi
 * `inventory-core` chi ghi mot `sourceId` cho mot kho, moi cap (phieu, kho)
 * la mot posting rieng voi `sourceId` khac nhau theo kho.
 */
function planVouchers(
  vouchers: NormalizedVoucher[],
  direction: ImportDirection,
  sourceType: ImportSourceType,
  mapping: MappingTable,
  catalogCodes: Set<string>,
  cutoff: string,
  plan: ImportPlan,
  quantityTypeByCode: Map<string, string>,
): void {
  for (const voucher of vouchers) {
    // Dong duoc ghi theo cap (phieu, kho).
    const byWarehouse = new Map<string, PlannedLine[]>();

    for (const line of voucher.lines) {
      plan.stats.readLines += 1;

      // Giao dich sau ngay cutoff khong ghi (chi dung khi BA chot nhap tiep).
      if (voucher.docDate > cutoff) {
        plan.afterCutoffLines += 1;
        continue;
      }

      const resolved = resolveMaterial(
        { materialCode: line.materialCode, warehouseCode: line.warehouseCode },
        mapping,
        catalogCodes,
      );

      const warehouseKey = line.warehouseCode || 'UNKNOWN';
      const sourceId = buildSourceId(
        direction,
        voucher.docDate,
        voucher.docNumber,
        warehouseKey,
      );

      if (!resolved.targetCode) {
        plan.stats.rejectedLines += 1;
        plan.rejected.push({
          sourceLineKey: buildSourceLineKey(voucher.sheet, line.excelRow),
          sourceId,
          docDate: voucher.docDate,
          warehouseCode: line.warehouseCode,
          materialCode: line.materialCode,
          materialName: line.materialName,
          quantity: line.quantity,
          status: resolved.status,
          note: resolved.note,
        });
        continue;
      }

      if (resolved.status === 'LOW_CONFIDENCE_MATCH') {
        plan.lowConfidenceLines += 1;
      }

      // H1 (BA 2026-12-07): so luong co phan le tren vat tu `INTEGER` -> loai
      // DONG do (khong rollback ca voucher). Cac dong hop le khac trong cung
      // phieu van duoc ghi so binh thuong.
      // Map RONG -> khong loai gi (khong doc duoc DB -> giu nguyen hanh vi cu).
      const fractionalNote = quantityTypeByCode.size
        ? checkFractionalQuantity(
            line.quantity,
            quantityTypeByCode.get(resolved.targetCode),
          )
        : null;
      if (fractionalNote) {
        plan.stats.rejectedLines += 1;
        plan.rejected.push({
          sourceLineKey: buildSourceLineKey(voucher.sheet, line.excelRow),
          sourceId,
          docDate: voucher.docDate,
          warehouseCode: line.warehouseCode,
          materialCode: resolved.targetCode,
          materialName: line.materialName,
          quantity: line.quantity,
          status: 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL',
          note: fractionalNote,
        });
        continue;
      }

      const planned = byWarehouse.get(warehouseKey) ?? [];
      byWarehouse.set(warehouseKey, planned);

      planned.push({
        sourceLineKey: buildSourceLineKey(voucher.sheet, line.excelRow),
        materialCode: resolved.targetCode,
        warehouseCode: line.warehouseCode,
        quantity: line.quantity,
        excelRow: line.excelRow,
      });
    }

    for (const [warehouseKey, lines] of byWarehouse) {
      if (!lines.length) continue;

      plan.vouchers.push({
        direction,
        sourceType,
        sourceId: buildSourceId(
          direction,
          voucher.docDate,
          voucher.docNumber,
          warehouseKey,
        ),
        docDate: voucher.docDate,
        docNumber: voucher.docNumber,
        sheet: voucher.sheet,
        warehouseCode: warehouseKey,
        lines,
      });
      plan.stats.plannedLines += lines.length;
      plan.stats.plannedVouchers += 1;
      if (direction === 'IN') plan.stats.inboundLines += lines.length;
      else plan.stats.outboundLines += lines.length;
    }

    // Phieu ma tat ca dong deu bi loai.
    if (!byWarehouse.size) {
      plan.skippedVouchers += 1;
    }
  }
}

/**
 * Lap ke hoach import day du.
 *
 * Thu tu xu ly:
 * 1. Ton dau (OPENING_BALANCE) ngay 2026-01-01.
 * 2. Nhap theo thu tu ngay nghiep vu.
 * 3. Xuat theo thu tu ngay nghiep vu.
 *
 * Ton dau phai ghi truoc de xuat khong lam ton am.
 */
export function buildImportPlan(input: BuildPlanInput): ImportPlan {
  const plan: ImportPlan = {
    vouchers: [],
    rejected: [],
    openingRejected: [],
    skippedVouchers: 0,
    afterCutoffLines: 0,
    lowConfidenceLines: 0,
    stats: {
      readLines: 0,
      plannedLines: 0,
      rejectedLines: 0,
      plannedVouchers: 0,
      inboundLines: 0,
      outboundLines: 0,
    },
  };

  const quantityTypeByCode = input.quantityTypeByCode ?? new Map<string, string>();

  if (input.includeOpeningBalance) {
    const opening = planOpeningBalance(
      input.stocktake,
      input.openingWarehouseCode,
      input.mapping,
      input.catalogCodes,
      plan.openingRejected,
      quantityTypeByCode,
    );
    if (opening) {
      plan.vouchers.push(opening);
      plan.stats.plannedVouchers += 1;
      plan.stats.plannedLines += opening.lines.length;
    }
  }

  planVouchers(
    input.inbound,
    'IN',
    IMPORT_SOURCE_TYPES.inbound,
    input.mapping,
    input.catalogCodes,
    input.cutoff,
    plan,
    quantityTypeByCode,
  );

  planVouchers(
    input.outbound,
    'OUT',
    IMPORT_SOURCE_TYPES.outbound,
    input.mapping,
    input.catalogCodes,
    input.cutoff,
    plan,
    quantityTypeByCode,
  );

  return plan;
}

/**
 * Lap voucher ton dau tu bao cao kiem kho.
 *
 * Chi ghi nhung ma co ton dau khac 0. Ma co ton dau am hoac khong hop le bi bo qua
 * va ghi vao danh sach can BA xac nhan (theo B1/B2).
 *
 * Ma vat tu trong bao cao kiem kho la **ma bang ke goc** (`N_A35`, `R_X_1`),
 * khong phai ma he thong. Phai phan giai qua `resolveMaterial` giong bang ke
 * nhap/xuat, neu khong se ghi vao DB mot ma khong ton tai va ghi so that bai
 * voi `MATERIAL_NOT_FOUND`.
 *
 * @param mapping Bang anh xa cua BA.
 * @param catalogCodes Ma vat tu co that trong danh muc he thong.
 * @param rejected Danh sach dong bi loai, de bao cao khong bi im lang.
 */
export function planOpeningBalance(
  stocktake: StocktakeRow[],
  warehouseCode: string,
  mapping?: MappingTable,
  catalogCodes?: Set<string>,
  rejected?: RejectedLine[],
  quantityTypeByCode?: Map<string, string>,
): PlannedVoucher | null {
  const lines: PlannedLine[] = [];
  const effectiveMapping = mapping ?? { bySourceCode: new Map(), rows: new Map(), filled: 0, empty: 0 };
  const effectiveCatalogCodes = catalogCodes ?? new Set<string>();
  const effectiveQuantityTypes = quantityTypeByCode ?? new Map<string, string>();

  for (const row of stocktake) {
    if (row.warehouseCode !== warehouseCode) continue;
    const opening = Number(row.opening);
    if (!Number.isFinite(opening) || opening === 0) continue;
    if (opening < 0) continue;

    const sourceId = `${IMPORT_SOURCE_TYPES.openingBalance}:${OPENING_BALANCE_DATE}:${warehouseCode}`;
    const resolved = resolveMaterial(
      { materialCode: row.materialCode, warehouseCode: row.warehouseCode },
      effectiveMapping,
      effectiveCatalogCodes,
    );

    if (!resolved.targetCode) {
      rejected?.push({
        sourceLineKey: buildSourceLineKey('OPENING', row.excelRow),
        sourceId,
        docDate: OPENING_BALANCE_DATE,
        warehouseCode: row.warehouseCode,
        materialCode: row.materialCode,
        materialName: row.materialName,
        quantity: row.opening,
        status: resolved.status,
        note: resolved.note,
      });
      continue;
    }

    // H1 (BA 2026-12-07): ton dau co phan le tren vat tu `INTEGER` -> loai DONG do.
    // Map RONG -> khong loai gi (khong doc duoc DB -> giu nguyen hanh vi cu).
    const fractionalNote = effectiveQuantityTypes.size
      ? checkFractionalQuantity(
          row.opening,
          effectiveQuantityTypes.get(resolved.targetCode),
        )
      : null;
    if (fractionalNote) {
      rejected?.push({
        sourceLineKey: buildSourceLineKey('OPENING', row.excelRow),
        sourceId,
        docDate: OPENING_BALANCE_DATE,
        warehouseCode: row.warehouseCode,
        materialCode: resolved.targetCode,
        materialName: row.materialName,
        quantity: row.opening,
        status: 'FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL',
        note: fractionalNote,
      });
      continue;
    }

    lines.push({
      sourceLineKey: buildSourceLineKey('OPENING', row.excelRow),
      materialCode: resolved.targetCode,
      warehouseCode: row.warehouseCode,
      quantity: opening.toFixed(3),
      excelRow: row.excelRow,
    });
  }

  if (!lines.length) return null;

  return {
    direction: 'IN',
    sourceType: IMPORT_SOURCE_TYPES.openingBalance,
    sourceId: `${IMPORT_SOURCE_TYPES.openingBalance}:${OPENING_BALANCE_DATE}:${warehouseCode}`,
    docDate: OPENING_BALANCE_DATE,
    docNumber: OPENING_BALANCE_DATE,
    sheet: 'OPENING',
    warehouseCode,
    lines,
  };
}

/** Tong hop bao cao theo ma lo (de doc nhanh). */
export function summarizePlan(plan: ImportPlan): Record<string, number> {
  const byStatus: Record<string, number> = {};
  for (const line of [...plan.rejected, ...plan.openingRejected]) {
    byStatus[line.status] = (byStatus[line.status] ?? 0) + 1;
  }
  return byStatus;
}
