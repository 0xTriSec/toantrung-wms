import { api } from "../../services/api";

/**
 * H4 (BA 2026-12-06, câu 15): "Dùng hàng thu hồi" — tạo PHIẾU XUẤT RIÊNG
 * từ kho thu hồi, dòng đã điền sẵn.
 *
 * Nguồn gợi ý: `GET /api/v1/ai-report/reuse-suggestions` — vật tư đang có tồn
 * tại kho thu hồi (`warehouse_type = 'RETURNS'`) với tình trạng `usable`.
 *
 * CHUẨN TÌNH TRẠNG (BA chốt câu 13): `usable | repair | discard`.
 * CHỈ `usable` mới được gợi ý tái sử dụng — `repair` (cần sửa) và `discard`
 * (loại bỏ) thì KHÔNG gợi ý xuất kho.
 *
 * ⚠ Đây là module THUẦN (không phụ thuộc React) để test được bằng vitest
 * mà không cần dựng component.
 */

/** Tình trạng vật tư thu hồi — khớp BE `common/recovery-condition.ts`. */
export type RecoveryCondition = "usable" | "repair" | "discard";

/** Tình trạng khi vật tư chưa được kiểm tra (chưa có phiếu thu hồi). */
export const RECOVERY_CONDITION_UNKNOWN = "CHUA_QC";

/** Vật tư thu hồi đủ điều kiện tái sử dụng (gợi ý xuất kho). */
export interface ReuseSuggestion {
  materialCode: string;
  /** Tên vật tư (BE trả `materialName`). */
  materialName?: string | null;
  /** Mã kho đang chứa hàng thu hồi (BE trả `warehouseCode`). */
  warehouseCode?: string | null;
  /** Tồn khả dụng tại kho thu hồi (chuỗi số, tối đa 3 chữ số lẻ). */
  quantity: string;
  /** Tình trạng QC — `usable | repair | discard | CHUA_QC`. */
  condition: string;
  /** Ghi chú QC. */
  note?: string | null;
}

/** Chuẩn hóa mọi biến thể tình trạng về giá trị chuẩn. */
export function normalizeRecoveryCondition(
  value: unknown
): RecoveryCondition | null {
  if (typeof value !== "string") return null;
  const raw = value.trim().toUpperCase();
  if (!raw) return null;
  switch (raw) {
    case "USABLE":
    case "TOT":
    case "TAI_SU_DUNG":
    case "GOOD":
    case "DUNG_DUOC":
      return "usable";
    case "REPAIR":
    case "CAN_SUA":
    case "BROKEN":
    case "DAMAGED":
      return "repair";
    case "DISCARD":
    case "LOAI_BO":
    case "SCRAP":
      return "discard";
    default:
      return null;
  }
}

/** Vật tư thu hồi có đủ điều kiện tái sử dụng để gợi ý xuất kho không? */
export function isReusableCondition(value: unknown): boolean {
  return normalizeRecoveryCondition(value) === "usable";
}

/**
 * Chỉ giữ lại các gợi ý ĐỦ ĐIỀU KIỆN tái sử dụng (`usable`).
 * `repair` / `discard` / `CHUA_QC` bị loại khỏi danh sách gợi ý xuất kho.
 */
export function filterReusableSuggestions(
  items: readonly ReuseSuggestion[]
): ReuseSuggestion[] {
  return items.filter((item) => isReusableCondition(item.condition));
}

export interface ReuseSuggestionsQuery {
  warehouseCode?: string;
  materialCode?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface ReuseSuggestionsResponse {
  total: number;
  asOf: string;
  items: ReuseSuggestion[];
}

/**
 * Gọi API gợi ý xuất kho thu hồi.
 *
 * Trả về DANH SÁCH ĐÃ LỌC (chỉ `usable`) — để FE không phải tự lọc lại và
 * không sót mã `repair`/`discard` vào phiếu xuất.
 */
export async function fetchReuseSuggestions(
  query: ReuseSuggestionsQuery = {}
): Promise<ReuseSuggestion[]> {
  const params = new URLSearchParams();
  if (query.warehouseCode) params.set("warehouseCode", query.warehouseCode);
  if (query.materialCode)
    params.set("materialCode", query.materialCode);
  if (query.q) params.set("q", query.q);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));

  const suffix = params.toString();
  const response = await api.get<ReuseSuggestionsResponse>(
    `/ai-report/reuse-suggestions${suffix ? `?${suffix}` : ""}`
  );
  const body = response?.data;
  const items = Array.isArray(body?.items) ? body.items : [];
  return filterReusableSuggestions(items);
}

/**
 * Dựng dòng phiếu xuất từ gợi ý tái sử dụng.
 *
 * @param suggestions các gợi ý đã lọc (`usable`).
 * @param quantityOf  hàm tính số lượng xuất cho một gợi ý (mặc định: lấy hết
 *                    tồn khả dụng, làm tròn 3 chữ số lẻ).
 * @returns danh sách dòng `{ materialCode, quantity }` để đưa vào form.
 */
export function toOutboundLines(
  suggestions: readonly ReuseSuggestion[],
  quantityOf: (item: ReuseSuggestion) => string = (item) => item.quantity
): Array<{ materialCode: string; quantity: string }> {
  return suggestions
    .map((item) => ({
      materialCode: item.materialCode,
      quantity: quantityOf(item),
    }))
    .filter(
      (line) =>
        Boolean(line.materialCode) &&
        Boolean(line.quantity) &&
        Number(line.quantity) > 0
    );
}
