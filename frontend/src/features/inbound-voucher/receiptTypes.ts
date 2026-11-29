/**
 * DANH MỤC "LOẠI NHẬP" — nguồn sự thật duy nhất cho dropdown Loại nhập.
 *
 * BA 2026-11-29: bỏ 2 lựa chọn
 *   - "Nhập vật tư thu hồi" (recovered)
 *   - "Nhập vật tư dư trả lại" (return)
 *
 * ⚠ HỢP ĐỒNG API: `receiptType` là thuần FE — KHÔNG gửi lên BE.
 *   (`CreateInboundPayload` không có trường này.) Nên thay đổi danh mục
 *   KHÔNG đụng API, KHÔNG đổi contract, KHÔNG ảnh hưởng module khác.
 *
 * Lưu ý dữ liệu lịch sử: phiếu nháp đã lưu trong localStorage có thể còn
 * `receiptType` thuộc 2 loại đã bỏ. Khi mở lại phiếu đó để sửa, ta dùng
 * `normalizeReceiptType()` để hạ về loại hợp lệ tương đương — không làm
 * mất phiếu, không báo lỗi khó hiểu.
 */

/** Mã loại nhập hợp lệ (khớp với `value` của dropdown). */
export type ReceiptTypeCode =
  | 'purchase'
  | 'production'
  | 'warranty'
  | 'other';

export interface ReceiptTypeOption {
  value: ReceiptTypeCode;
  label: string;
}

/**
 * Danh sách loại nhập được chọn trên UI.
 * Thứ tự hiển thị giữ nguyên như trước, chỉ bỏ 2 mục bị cấm.
 */
export const RECEIPT_TYPE_OPTIONS: readonly ReceiptTypeOption[] = [
  { value: 'purchase', label: 'Nhập mua' },
  { value: 'production', label: 'Nhập thành phẩm' },
  { value: 'warranty', label: 'Nhập hàng bảo hành thay thế' },
  { value: 'other', label: 'Nhập khác' },
] as const;

/**
 * 2 loại bị BA cấm — giữ lại để:
 * 1. Nhận diện dữ liệu cũ trong localStorage.
 * 2. Chặn nếu gọi trực tiếp hàm không qua dropdown.
 */
export const DISABLED_RECEIPT_TYPES = ['return', 'recovered'] as const;

/** Tập mã hợp lệ để tra cứu nhanh. */
const ALLOWED_RECEIPT_TYPES = new Set<string>(
  RECEIPT_TYPE_OPTIONS.map((option) => option.value),
);

/** Loại nhập mặc định khi tạo phiếu. */
export const DEFAULT_RECEIPT_TYPE: ReceiptTypeCode = 'purchase';

/** Kiểm tra 1 mã có nằm trong danh mục hợp lệ không. */
export function isAllowedReceiptType(value: unknown): value is ReceiptTypeCode {
  return typeof value === 'string' && ALLOWED_RECEIPT_TYPES.has(value);
}

/**
 * Chuẩn hóa loại nhập của dữ liệu CŨ về loại hợp lệ.
 *
 * - `return`    (Nhập vật tư dư trả lại)  -> `purchase` (Nhập mua)
 * - `recovered` (Nhập vật tư thu hồi)    -> `purchase` (Nhập mua)
 * - rỗng/không hợp lệ                   -> `purchase` (mặc định)
 * - hợp lệ                              -> giữ nguyên
 *
 * Không dùng `other` làm fallback vì "Nhập khác" là loại nghiệp vụ thật và
 * người dùng có thể đã chọn có chủ ý; chỉ chuẩn hóa khi giá trị không còn hợp lệ.
 */
export function normalizeReceiptType(value: unknown): ReceiptTypeCode {
  if (isAllowedReceiptType(value)) return value;
  return DEFAULT_RECEIPT_TYPE;
}

/**
 * Nhãn hiển thị của loại nhập.
 * Dùng cho bảng lịch sử (nơi còn dữ liệu cũ với nhãn dạng chữ, ví dụ "Mua hàng",
 * "Nhập thành phẩm") — không đổi dữ liệu lịch sử.
 */
export function receiptTypeLabel(value: string | null | undefined): string {
  if (!value) return '—';
  const found = RECEIPT_TYPE_OPTIONS.find((option) => option.value === value);
  if (found) return found.label;
  // Giá trị lịch sử (dạng chữ) — trả nguyên để không mất thông tin.
  return value;
}

/** Tình trạng vật tư dùng cho phiếu nhập thông thường. */
export const CONDITION_OPTIONS = [
  { value: 'good', label: 'Bình thường' },
  { value: 'damaged', label: 'Có hư hỏng' },
  { value: 'other', label: 'Khác' },
] as const;

/**
 * Tình trạng cũ của phiếu "vật tư thu hồi" (usable/repair/discard).
 * Loại nhập này đã bỏ nên các giá trị này không còn chọn được,
 * nhưng phiếu nháp cũ trong localStorage có thể vẫn còn.
 */
export const LEGACY_RECOVERED_CONDITIONS = ['usable', 'repair', 'discard'] as const;

/**
 * Chuẩn hóa tình trạng vật tư của dữ liệu CŨ về giá trị hợp lệ.
 *
 * - usable (Dùng được)  -> good (Bình thường)
 * - repair (Cần sửa)    -> damaged (Có hư hỏng)
 * - discard (Loại bỏ)   -> other (Khác)
 * - rỗng/không hợp lệ  -> undefined (để trống, người dùng tự chọn)
 */
export function normalizeCondition(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (CONDITION_OPTIONS.some((option) => option.value === value)) return value;
  switch (value) {
    case 'usable':
      return 'good';
    case 'repair':
      return 'damaged';
    case 'discard':
      return 'other';
    default:
      return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* Kho thu hồi (BA 2026-11-29)                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Mã kho thu hồi. Trong DB, kho này có `warehouse_type = 'RETURNS'`.
 * Vật tư thu hồi về kho này đến TỪ CÔNG TRÌNH, không từ nhà cung cấp.
 */
export const RECOVERY_WAREHOUSE_CODE = 'THUHOI';

/**
 * Kho nhập này có phải kho thu hồi không?
 *
 * Dùng để quyết định:
 *  - Ẩn ô "Mã KH / Đối tượng nhập" (vật tư thu hồi không có NCC).
 *  - Bắt buộc nhập Mã SPCT (công trình) để truy vết nguồn gốc vật tư.
 *  - Submit qua `POST /recovery/returns` thay vì `POST /inbound-vouchers`.
 *
 * So sánh không phân biệt hoa/thường + trim để chịu được dữ liệu gõ tay.
 */
export function isRecoveryWarehouse(warehouseCode: unknown): boolean {
  if (typeof warehouseCode !== 'string') return false;
  return warehouseCode.trim().toUpperCase() === RECOVERY_WAREHOUSE_CODE;
}

/**
 * Tình trạng vật tư thu hồi — khác bộ "Tình trạng" của phiếu nhập thông thường.
 *
 * `usable` (Dùng được) | `repair` (Cần sửa) | `discard` (Loại bỏ)
 */
export const RECOVERY_CONDITION_OPTIONS = [
  { value: 'usable', label: 'Dùng được' },
  { value: 'repair', label: 'Cần sửa' },
  { value: 'discard', label: 'Loại bỏ' },
] as const;

/** Tình trạng vật tư thu hồi mặc định khi tạo phiếu. */
export const DEFAULT_RECOVERY_CONDITION = 'usable';

/** Kiểm tra tình trạng vật tư thu hồi có hợp lệ không. */
export function isRecoveryCondition(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    RECOVERY_CONDITION_OPTIONS.some((option) => option.value === value)
  );
}
