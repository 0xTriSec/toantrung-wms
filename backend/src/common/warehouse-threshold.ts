/**
 * H3 (BA 2026-12-06, câu 40) — NGƯỠNG CẢNH BÁO THEO KHO.
 *
 * VÌ SAO CẦN LỚP NÀY:
 *   Bảng `material_thresholds` (GĐ4) khoá theo MÃ VẬT TƯ — cùng một mã vật tư
 *   chỉ có MỘT ngưỡng, không phân biệt được "ngưỡng ở kho cty" với "ngưỡng ở
 *   kho thu hồi". BA hỏi đúng câu này (câu 40): ngưỡng có khác nhau giữa các
 *   kho không?
 *
 *   H3 trả lời: CÓ. Thêm bảng `warehouse_thresholds` khoá theo (KHO, MÃ).
 *   Bảng cũ GIỮ NGUYÊN (dữ liệu đang có vẫn chạy y như cũ) — đây là thay đổi
 *   additive, không phá gì.
 *
 * NGUỒN SỰ THẬT:
 *   - Công thức A–H: `threshold-rules.ts` (đã khớp file BA, không đổi).
 *   - Ngưỡng theo kho: bảng `warehouse_thresholds` + fallback `material_thresholds`.
 *
 * THỨ TỰ ƯU TIÊN KHI TÍNH CẢNH BÁO:
 *   1. `warehouse_thresholds` cho ĐÚNG (kho, mã)  -> ngưỡng của kho đó.
 *   2. `material_thresholds` cho mã              -> ngưỡng chung (dữ liệu cũ).
 *   3. Không có gì                               -> dùng công thức BA A–H.
 */

import { Prisma } from '@prisma/client';
import {
  computeThresholdRow,
  type ThresholdGroupCode,
} from '../modules/ai-assistant/tools/threshold-rules';

/** Nhóm ngưỡng A–H hợp lệ (khớp `threshold-rules.ts`). */
export const THRESHOLD_GROUP_CODES: readonly ThresholdGroupCode[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
];

/** Ngưỡng theo kho đã đọc từ DB (đã chuẩn hoá về số). */
export interface WarehouseThresholdRow {
  /** Mã kho (để ghép với dòng cảnh báo). */
  warehouseCode: string;
  /** Mã vật tư. */
  materialCode: string;
  /** Nhóm ngưỡng A–H (nếu có). */
  groupCode?: string | null;
  /** Tháng dự phòng (nếu có). */
  safetyMonths?: number | null;
  /** Ngưỡng ghi đè bởi kế toán kho (nếu có). */
  manualThreshold?: number | null;
}

/** Kết quả tra cứu ngưỡng cho MỘT (kho, mã). */
export interface ResolvedThreshold {
  /** Nguồn ngưỡng — để báo cáo/log biết ngưỡng lấy từ đâu. */
  source: 'WAREHOUSE' | 'MATERIAL' | 'COMPUTED';
  /** Ngưỡng ghi đè bởi kế toán kho (nếu có) — ưu tiên cao nhất. */
  manualThreshold: number | null;
  /** Nhóm ngưỡng A–H đã biết (nếu có). */
  groupCode: ThresholdGroupCode | null;
  /** Tháng dự phòng (nếu có). */
  safetyMonths: number | null;
}

/** Chuẩn hoá mã nhóm về kiểu hợp lệ (A–H). */
export function normalizeGroupCode(value: unknown): ThresholdGroupCode | null {
  const raw = String(value ?? '').trim().toUpperCase();
  if (!raw) return null;
  const code = raw.charAt(0);
  return THRESHOLD_GROUP_CODES.includes(code as ThresholdGroupCode)
    ? (code as ThresholdGroupCode)
    : null;
}

/**
 * Tra ngưỡng cho một (kho, mã).
 *
 * @param warehouseRows ngưỡng theo kho đã đọc từ `warehouse_thresholds`.
 * @param materialRow    ngưỡng chung đã đọc từ `material_thresholds` (nếu có).
 */
export function resolveThreshold(
  warehouseRows: readonly WarehouseThresholdRow[],
  warehouseCode: string,
  materialCode: string,
  materialRow?: {
    groupCode?: string | null;
    safetyMonths?: number | null;
    manualThreshold?: number | null;
  } | null,
): ResolvedThreshold {
  const wh = String(warehouseCode ?? '').trim().toUpperCase();
  const code = String(materialCode ?? '').trim().toUpperCase();

  // 1. Ngưỡng RIÊNG của kho (ưu tiên cao nhất).
  const exact = warehouseRows.find(
    (row) =>
      String(row.warehouseCode ?? '').trim().toUpperCase() === wh &&
      String(row.materialCode ?? '').trim().toUpperCase() === code,
  );
  if (exact) {
    return {
      source: 'WAREHOUSE',
      manualThreshold: exact.manualThreshold ?? null,
      groupCode: normalizeGroupCode(exact.groupCode),
      safetyMonths: exact.safetyMonths ?? null,
    };
  }

  // 2. Ngưỡng CHUNG theo mã (dữ liệu GĐ4 đang có).
  if (materialRow) {
    return {
      source: 'MATERIAL',
      manualThreshold: materialRow.manualThreshold ?? null,
      groupCode: normalizeGroupCode(materialRow.groupCode),
      safetyMonths: materialRow.safetyMonths ?? null,
    };
  }

  // 3. Không có -> dùng công thức BA A–H.
  return {
    source: 'COMPUTED',
    manualThreshold: null,
    groupCode: null,
    safetyMonths: null,
  };
}

/**
 * Tính dòng cảnh báo cho một (kho, mã) với ngưỡng ĐÃ tra cứu.
 *
 * Hàm thuần — dễ test, không cần DB.
 */
export function computeWarehouseThresholdRow(args: {
  warehouseCode: string;
  warehouseType?: string | null;
  materialGroup?: string | null;
  materialCode: string;
  monthsObserved?: number;
  closingStock: number;
  outbound?: number | null;
  hasStockData?: boolean;
  threshold: ResolvedThreshold;
}) {
  // Ngưỡng ghi đè tay -> dùng đúng con số đó, KHÔNG suy ra nhóm A–H.
  // Ngược lại: nếu có nhóm/tháng dự phòng từ DB thì dùng, còn không thì
  // để `threshold-rules.ts` tự phân nhóm theo xuất trung bình/tháng.
  const manualThreshold = args.threshold.manualThreshold;

  const computed = computeThresholdRow({
    warehouseCode: args.warehouseCode,
    warehouseType: args.warehouseType ?? null,
    materialGroup: args.materialGroup ?? null,
    materialCode: args.materialCode,
    monthsObserved: args.monthsObserved,
    manualThreshold,
    closingStock: args.closingStock,
    outbound: args.outbound ?? null,
    hasStockData: args.hasStockData ?? true,
  });

  return {
    ...computed,
    /** Nguồn ngưỡng đã dùng. */
    thresholdSource: args.threshold.source,
    /** Nhóm ngưỡng lấy từ DB (nếu có) — có thể khác nhóm tự phân loại. */
    configuredGroupCode: args.threshold.groupCode,
    /** Tháng dự phòng lấy từ DB (nếu có). */
    configuredSafetyMonths: args.threshold.safetyMonths,
  };
}

/**
 * Chuẩn hoá một bản ghi `warehouse_thresholds` từ DB thành dòng dùng được.
 *
 * Dùng `Prisma.Decimal` để không làm mất phần thập phân.
 */
export function toWarehouseThresholdRow(raw: {
  warehouse?: { warehouseCode?: string | null } | null;
  warehouseCode?: string | null;
  materialCode: string;
  groupCode?: string | null;
  safetyMonths?: Prisma.Decimal | number | null;
  manualThreshold?: Prisma.Decimal | number | null;
}): WarehouseThresholdRow {
  const toNumber = (value: Prisma.Decimal | number | null | undefined) => {
    if (value === null || value === undefined) return null;
    const n = value instanceof Prisma.Decimal ? value.toNumber() : Number(value);
    return Number.isFinite(n) ? n : null;
  };

  return {
    warehouseCode: String(
      raw.warehouse?.warehouseCode ?? raw.warehouseCode ?? '',
    )
      .trim()
      .toUpperCase(),
    materialCode: String(raw.materialCode ?? '').trim().toUpperCase(),
    groupCode: normalizeGroupCode(raw.groupCode),
    safetyMonths: toNumber(raw.safetyMonths),
    manualThreshold: toNumber(raw.manualThreshold),
  };
}
