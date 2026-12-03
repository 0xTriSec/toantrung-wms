import { Decimal } from '@prisma/client/runtime/library';
const ExactQuantity = Decimal.clone({ precision: 65 });
/**
 * GD5: Hang muc ngung canh bao nhap kho - ham tinh thuan tuy.
 *
 * Tach rieng khoi adapter de bai kiem tra doi chieu voi file BA (Excel) goi
 * DUNG cung mot ham ma tool `get_low_stock_alerts` dung khi chay that.
 *
 * Cong thuc theo BA (sheet "Nguong canh bao"):
 *   XuatTB            = SL xuat / so thang quan sat
 *   NguongTinhToan    = MAX(nguong san, CEIL(XuatTB * thang du phong))
 *   NguongApDung      = nguong nhap tay (neu co) ?? NguongTinhToan
 *   TonThucTe         = thuc kiem (neu co) ?? ton cuoi so
 *   Thieu             = MAX(0, NguongApDung - TonThucTe)
 *
 * Thu tu phan nhom (theo dung file BA):
 *   H (kho thu hoi HOAC nhom vat tu thu hoi) -> G (thieu so lieu)
 *   -> F (khong xuat) -> A..E (theo xuat trung binh/thang)
 */

/**
 * So thang quan sat mac dinh.
 *
 * Excel cua BA dung SO CO Dinh 8.77 thang cho anh chup ngay 24/09/2026
 * (cong thuc Excel: ROUND((ngayBatDau - ngayKiemKho + 1)/30.4375, 2)).
 *
 * He thong chay that TINH THEO KY tu `from` den `to` (xem `monthsObservedForPeriod`),
 * toi thieu 1 thang. Hanh vi toi thieu 1 thang giu nguyen cho den khi BA xac nhan.
 */
export const DEFAULT_MONTHS_OBSERVED = 8.77;

/**
 * So ngay trong mot thang theo file BA. HANG SO DUY NHAT - dung chung moi noi.
 * KHONG dung 30.44 o bat ky dau nao.
 */
export const DAYS_PER_MONTH = 30.4375;

/** He so "sap cham nguong". */
export const NEAR_THRESHOLD_FACTOR = 1.5;

/** Nguong san toi thieu (don vi tinh cua vat tu). */
export const MIN_SAFETY_THRESHOLD = 1;

export type ThresholdGroupCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

/** Loai kho theo contract Inventory Query: MATERIAL | TOOL | RECOVERED. */
export type StockType = 'MATERIAL' | 'TOOL' | 'RECOVERED';

/**
 * Ban do `warehouse_type` -> `stockType`.
 *
 * Nguon duy nhat: `INVENTORY_QUERY_POLICY.stockTypes` (module inventory-journal).
 * Gia tri thuc co trong DB theo `.env.example` va `backend/test/inventory-query.e2e-spec.ts`:
 *   NORMAL -> MATERIAL, TOOLS -> TOOL, RETURNS -> RECOVERED
 *
 * Khong giu danh sach chuoi rieng (RETURN/THU/RECOV/RECOVER): kho thu hoi duoc
 * xac dinh bang GIA TRI `warehouse_type` trong DB qua bang do nay.
 */
export const STOCK_TYPE_BY_WAREHOUSE_TYPE: Record<string, StockType> = {
  NORMAL: 'MATERIAL',
  TOOLS: 'TOOL',
  RETURNS: 'RECOVERED',
};

/** Do kho thu hoi theo `warehouse_type` trong DB (dung chung bang do o tren). */
export function stockTypeForWarehouse(warehouseType?: string | null): StockType | undefined {
  const key = String(warehouseType ?? '').trim().toUpperCase();
  if (!key) return undefined;
  return STOCK_TYPE_BY_WAREHOUSE_TYPE[key];
}

/** Kho thu hoi khi `warehouse_type` cua no map sang `stockType = RECOVERED`. */
export function isRecoveredWarehouse(warehouseType?: string | null): boolean {
  return stockTypeForWarehouse(warehouseType) === 'RECOVERED';
}

/** Nhan dien nhom vat tu thu hoi (theo ten nhom vat tu cua BA). */
export function isRecoveredMaterialGroup(materialGroup?: string | null): boolean {
  const group = String(materialGroup ?? '').trim().toUpperCase();
  if (!group) return false;
  return group.includes('VẬT TƯ THU HỒI') || group.includes('VAT TU THU HOI');
}

/** Nguon ton thuc te dung de canh bao. */
export type StockSourceMode = 'LEDGER' | 'APPROVED_COUNT';

export interface ThresholdInputRow {
  /** Ma kho (hien thi). */
  warehouseCode: string;
  stockType?: StockType;
  /** Ten kho (hien thi). */
  warehouseName?: string | null;
  /** `warehouse_type` trong DB: NORMAL | TOOLS | RETURNS. */
  warehouseType?: string | null;
  /** Ten nhom vat tu cua BA (doc tu `materials.category`). */
  materialGroup?: string | null;
  /** Ma vat tu. */
  materialCode: string;
  /** So thang quan sat dung de tinh xuat trung binh. */
  monthsObserved?: number;
  /** Nguong nhap tay ghi de (neu co). */
  manualThreshold?: number | null;
  /** Ton thuc te dung cho viec canh bao. */
  closingStock: number;
  /** So luong xuat trong ky; null = chua co so lieu xuat. */
  outbound?: number | null;
  /**
   * Co so lieu ton thuc te hay khong.
   *
   * Mac dinh `true`. Dat `false` khi ton so khong doc duoc (NaN) de tranh
   * bao canh bao "HET HANG" gia - khi do phai bao "thieu so lieu".
   */
  hasStockData?: boolean;
}

export interface ThresholdComputation {
  groupCode: ThresholdGroupCode;
  groupLabel: string;
  safetyMonths: number | null;
  /** Xuat trung binh/thang; null khi thieu so lieu xuat (Excel de trong). */
  avgOutboundPerMonth: number | null;
  calculatedThreshold: number | null;
  appliedThreshold: number | null;
  closing: number;
  shortage: number | null;
  status: string;
}

/** Nhan nhom va thang du phong theo xuat trung binh/thang cua BA. */
export function classifyByAvgOutbound(avgOutboundPerMonth: number): {
  groupCode: ThresholdGroupCode;
  groupLabel: string;
  safetyMonths: number;
} {
  if (avgOutboundPerMonth >= 500) {
    return { groupCode: 'A', groupLabel: 'A – Tiêu hao rất nhanh', safetyMonths: 1 };
  }
  if (avgOutboundPerMonth >= 50) {
    return { groupCode: 'B', groupLabel: 'B – Tiêu hao nhanh', safetyMonths: 1 };
  }
  if (avgOutboundPerMonth >= 5) {
    return { groupCode: 'C', groupLabel: 'C – Tiêu hao trung bình', safetyMonths: 1.5 };
  }
  if (avgOutboundPerMonth >= 0.5) {
    return { groupCode: 'D', groupLabel: 'D – Tiêu hao chậm', safetyMonths: 2 };
  }
  return { groupCode: 'E', groupLabel: 'E – Tiêu hao rất chậm', safetyMonths: 3 };
}

/** Tinh mot dong nguong canh bao theo cong thuc BA. */
export function computeThresholdRow(row: ThresholdInputRow): ThresholdComputation {
  const monthsObserved = row.monthsObserved ?? DEFAULT_MONTHS_OBSERVED;
  const outbound =
    row.outbound === null || row.outbound === undefined ? null : Number(row.outbound);

  // Thu tu BA: H truoc G truoc F truoc A..E.
  const isRecovered =
    row.stockType === 'RECOVERED' || isRecoveredWarehouse(row.warehouseType) || isRecoveredMaterialGroup(row.materialGroup);

  let groupCode: ThresholdGroupCode;
  let groupLabel: string;
  let safetyMonths: number | null;
  let avgOutboundPerMonth: number | null = null;

  if (isRecovered) {
    groupCode = 'H';
    groupLabel = 'H – Vật tư thu hồi';
    safetyMonths = null;
  } else if (outbound === null || !Number.isFinite(outbound)) {
    groupCode = 'G';
    groupLabel = 'G – Thiếu số liệu';
    safetyMonths = null;
  } else if (outbound === 0) {
    groupCode = 'F';
    groupLabel = 'F – Không xuất trong kỳ';
    safetyMonths = null;
  } else {
    avgOutboundPerMonth = outbound / monthsObserved;
    const classified = classifyByAvgOutbound(avgOutboundPerMonth);
    groupCode = classified.groupCode;
    groupLabel = classified.groupLabel;
    safetyMonths = classified.safetyMonths;
  }

  // Excel van tinh xuat trung binh cho dong co so xuat (ke ca nhom H),
  // chi de trong khi THIEU so lieu xuat.
  if (avgOutboundPerMonth === null && outbound !== null && Number.isFinite(outbound)) {
    avgOutboundPerMonth = outbound / monthsObserved;
  }

  const closing = Number(row.closingStock ?? 0);

  let calculatedThreshold: number | null = null;
  if (groupCode !== 'F' && groupCode !== 'G' && groupCode !== 'H') {
    calculatedThreshold = Math.max(
      MIN_SAFETY_THRESHOLD,
      Math.ceil((avgOutboundPerMonth ?? 0) * (safetyMonths ?? 0)),
    );
  }

  const hasManual = row.manualThreshold !== null && row.manualThreshold !== undefined;
  const appliedThreshold = hasManual
    ? Number(row.manualThreshold)
    : calculatedThreshold;

  const shortage =
    appliedThreshold === null || appliedThreshold === undefined
      ? null
      : Math.max(0, appliedThreshold - closing);

  const status = deriveStatus({
    groupCode,
    closing,
    appliedThreshold,
    hasStockData: row.hasStockData ?? Number.isFinite(closing),
  });

  return {
    groupCode,
    groupLabel,
    safetyMonths,
    avgOutboundPerMonth,
    calculatedThreshold,
    appliedThreshold,
    closing,
    shortage,
    status,
  };
}

/** Nhan tinh trang canh bao theo dung nhan BA. */
export function deriveStatus(args: {
  groupCode: ThresholdGroupCode;
  closing: number | string | Decimal;
  appliedThreshold: number | string | Decimal | null;
  hasStockData: boolean;
}): string {
  const { groupCode, closing, appliedThreshold, hasStockData } = args;
  if (groupCode === 'H') return 'Thu hồi – theo dõi tồn';
  if (groupCode === 'G' || !hasStockData) return 'Thiếu số liệu – cần bổ sung';
  if (groupCode === 'F') {
    return new ExactQuantity(closing).lte(0)
      ? 'Hết hàng – chưa phát sinh xuất'
      : 'Không xuất trong kỳ – theo dõi';
  }
  if (appliedThreshold === null) return 'Thiếu số liệu – cần bổ sung';
  if (new ExactQuantity(closing).lte(0)) return 'HẾT HÀNG';
  if (new ExactQuantity(closing).lt(appliedThreshold)) return 'Dưới ngưỡng';
  if (new ExactQuantity(closing).lt(new ExactQuantity(appliedThreshold).times(NEAR_THRESHOLD_FACTOR))) return 'Sắp chạm ngưỡng';
  return 'An toàn';
}

/**
 * Quy doi so thang quan sat tu ky (from..to), toi thieu 1 thang.
 *
 * Excel cua BA dung so thang CO DINH 8.77 cho anh chup 24/09/2026.
 * He thong chay that tinh theo ky that; hanh vi toi thieu 1 thang giu nguyen
 * cho den khi BA xac nhan.
 *
 * Ky cung ngay (from == to) van la 1 ngay quan sat -> it nhat 1 thang.
 * Chi khi `to` nam TRUOC `from` (ky khong hop le) moi dung so thang mac dinh.
 */
export function monthsObservedForPeriod(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00+07:00`).getTime();
  const end = new Date(`${to}T00:00:00+07:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return DEFAULT_MONTHS_OBSERVED;
  }
  const days = (end - start) / 86400000 + 1;
  return Math.max(1, Math.round((days / DAYS_PER_MONTH) * 100) / 100);
}

/** Production decimal path; legacy numeric helpers remain compatible with BA fixtures. */
export function computeThresholdRowExact(row: Omit<ThresholdInputRow, 'closingStock' | 'outbound' | 'manualThreshold'> & {
  closingStock: string | number | Decimal;
  outbound?: string | number | Decimal | null;
  manualThreshold?: string | number | Decimal | null;
}) {
  const months = new ExactQuantity(row.monthsObserved ?? DEFAULT_MONTHS_OBSERVED);
  const outbound = row.outbound == null ? null : new ExactQuantity(row.outbound);
  const avg = outbound?.isFinite() ? outbound.div(months) : null;
  let classification: { groupCode: ThresholdGroupCode; groupLabel: string; safetyMonths: number | null };
  if (row.stockType === 'RECOVERED' || isRecoveredWarehouse(row.warehouseType) || isRecoveredMaterialGroup(row.materialGroup))
    classification = { groupCode: 'H', groupLabel: 'H – Vật tư thu hồi', safetyMonths: null };
  else if (!avg || !avg.isFinite())
    classification = { groupCode: 'G', groupLabel: 'G – Thiếu số liệu', safetyMonths: null };
  else if (outbound!.isZero())
    classification = { groupCode: 'F', groupLabel: 'F – Không xuất trong kỳ', safetyMonths: null };
  else {
    // Pass only an exact classification boundary, never a rounded stock quantity.
    const boundary = avg.gte(500) ? 500 : avg.gte(50) ? 50 : avg.gte(5) ? 5 : avg.gte('0.5') ? 0.5 : 0;
    classification = classifyByAvgOutbound(boundary);
  }
  const closing = new ExactQuantity(row.closingStock);
  const calculatedThreshold = classification.safetyMonths === null || !avg ? null :
    ExactQuantity.max(MIN_SAFETY_THRESHOLD, avg.times(classification.safetyMonths).ceil());
  const appliedThreshold = row.manualThreshold == null ? calculatedThreshold : new ExactQuantity(row.manualThreshold);
  const shortage = appliedThreshold === null ? null : ExactQuantity.max(0, appliedThreshold.minus(closing));
  return { ...classification, avgOutboundPerMonth: avg, calculatedThreshold, appliedThreshold, closing, shortage,
    status: deriveStatus({ groupCode: classification.groupCode, closing, appliedThreshold,
      hasStockData: row.hasStockData ?? closing.isFinite() }),
  };
}
