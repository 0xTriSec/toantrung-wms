/**
 * H3 (BA 2026-12-06, câu 40) — CẢNH BÁO TỒN THẤP THEO KHO (frontend).
 *
 * VI SAO TÁCH MODULE RIÊNG:
 *   Trang `/ai-report` tab 2 đã dài, phần "lọc theo kho" cần logic thuần để
 *   test được bằng vitest mà không cần dựng component.
 *
 * BA HỎI (câu 40): ngưỡng có khác nhau giữa kho cty và kho thu hồi không?
 *   → CÓ. BE đọc bảng `warehouse_thresholds` (khoá theo KHO + MÃ).
 *   FE hiển thị nguồn ngưỡng để kế toán biết đang dùng ngưỡng nào.
 */

/** Nguồn của ngưỡng (khớp response BE). */
export type ThresholdSource = 'WAREHOUSE' | 'MATERIAL' | 'COMPUTED';

/** Kho trong danh sách lọc. */
export interface WarehouseOption {
  warehouseCode: string;
  warehouseName: string;
  /** `NORMAL | TOOLS | RETURNS` — dùng để gắn nhãn (kho thu hồi…). */
  warehouseType?: string | null;
}

/** Nhãn tiếng Việt cho loại kho — giúp kế toán phân biệt kho thu hồi. */
export function warehouseTypeLabel(type?: string | null): string {
  const key = String(type ?? '').trim().toUpperCase();
  if (key === 'RETURNS') return 'Kho thu hồi';
  if (key === 'TOOLS') return 'Kho thiết bị';
  if (key === 'NORMAL') return 'Kho thường';
  return 'Kho';
}

/** Nhãn tiếng Việt cho nguồn ngưỡng. */
export function thresholdSourceLabel(source?: string | null): string {
  switch (String(source ?? '').trim().toUpperCase()) {
    case 'WAREHOUSE':
      return 'Ngưỡng riêng của kho';
    case 'MATERIAL':
      return 'Ngưỡng chung theo mã';
    default:
      return 'Tính theo công thức BA';
  }
}

/** Màu badge theo nguồn ngưỡng. */
export function thresholdSourceColor(source?: string | null): string {
  switch (String(source ?? '').trim().toUpperCase()) {
    case 'WAREHOUSE':
      return 'purple';
    case 'MATERIAL':
      return 'blue';
    default:
      return 'default';
  }
}

/**
 * Lọc danh sách cảnh báo theo KHO.
 *
 * So khớp KHÔNG phân biệt hoa thường và cho phép khớp MỘT PHẦN — vì BE
 * trả `warehouseCode` là mã kho thật (KCTY, THUHOI…) còn người dùng có thể
 * gõ "CTY".
 */
export function filterByWarehouse<T extends { warehouseCode?: string | null }>(
  items: readonly T[],
  warehouseCode: string,
): T[] {
  const needle = String(warehouseCode ?? '').trim().toUpperCase();
  if (!needle) return [...items];
  return items.filter((item) =>
    String(item.warehouseCode ?? '').toUpperCase().includes(needle),
  );
}

/**
 * Lọc danh sách cảnh báo theo MÃ VẬT TƯ (khớp một phần).
 */
export function filterByMaterial<T extends { materialCode?: string | null }>(
  items: readonly T[],
  materialCode: string,
): T[] {
  const needle = String(materialCode ?? '').trim().toUpperCase();
  if (!needle) return [...items];
  return items.filter((item) =>
    String(item.materialCode ?? '').toUpperCase().includes(needle),
  );
}

/**
 * Lọc theo từ khoá tự do (mã kho + mã vật tư + tên vật tư).
 */
export function filterByKeyword<
  T extends {
    warehouseCode?: string | null;
    materialCode?: string | null;
    materialName?: string | null;
  },
>(items: readonly T[], keyword: string): T[] {
  const needle = String(keyword ?? '').trim().toLowerCase();
  if (!needle) return [...items];
  return items.filter((item) => {
    const hay = `${item.warehouseCode ?? ''} ${item.materialCode ?? ''} ${item.materialName ?? ''}`.toLowerCase();
    return hay.includes(needle);
  });
}

/**
 * Đếm số dòng theo tình trạng cảnh báo — dùng cho thẻ KPI.
 */
export function countByStatus<T extends { status?: string | null }>(
  items: readonly T[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const key = String(item.status ?? '').trim();
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Chuẩn bị danh sách kho cho ô chọn (Select).
 *
 * Sắp xếp: kho thu hồi CUỐI (để không chen giữa kho thường), tên A–Z.
 */
export function toWarehouseOptions(
  warehouses: readonly WarehouseOption[],
): Array<{ value: string; label: string }> {
  return [...warehouses]
    .filter((w) => Boolean(String(w.warehouseCode ?? '').trim()))
    .sort((a, b) => {
      const aReturns = String(a.warehouseType ?? '').toUpperCase() === 'RETURNS';
      const bReturns = String(b.warehouseType ?? '').toUpperCase() === 'RETURNS';
      if (aReturns !== bReturns) return aReturns ? 1 : -1;
      return String(a.warehouseCode).localeCompare(String(b.warehouseCode));
    })
    .map((w) => ({
      value: String(w.warehouseCode).trim().toUpperCase(),
      label: `${String(w.warehouseCode).trim().toUpperCase()} — ${
        w.warehouseName ?? ''
      } (${warehouseTypeLabel(w.warehouseType)})`,
    }));
}
