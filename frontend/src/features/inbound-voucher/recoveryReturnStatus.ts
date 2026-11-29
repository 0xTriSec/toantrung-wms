/**
 * NGUỒN SỰ THẬT DUY NHẤT cho nhãn trạng thái PHIẾU THU HỒI.
 *
 * BA 2026-11-29 (lần 2): trạng thái `PENDING_PROCESSING` của bảng
 * `material_returns` bị hiển thị thô (đúng ký tự DB) ở Nhật ký Nhập – Xuất
 * (`/inventory/journal`) -> kế toán không hiểu.
 *
 * BA 2026-11-29 (lần 3) — SỬA NHÃN: hiển thị **"Thu hồi"** (KHÔNG phải
 * "Thu hồi mới"). Lý do: "Thu hồi" là **TRẠNG THÁI** của phiếu, đồng bộ
 * với cách gọi trạng thái ở các trang khác ("Hoàn thành", "Đã hủy");
 * cụm "mới" làm nhãn trông như sự kiện chứ không phải trạng thái.
 * Yêu cầu cũng nêu rõ: **đồng bộ logic hiển thị với trạng thái các trang**.
 *
 * NGUYÊN TẮC (giữ đúng tinh thần "không đụng API"):
 * - Hàm THUẦN, không gọi mạng, không side-effect.
 * - Trạng thái lạ/không xác định -> KHÔNG ném lỗi, KHÔNG bịa nhãn; trả về
 *   `null` để caller tự quyết định hiển thị fallback an toàn.
 * - KHÔNG đổi mã trạng thái trong DB, KHÔNG đổi contract API.
 */

/** Mã trạng thái phiếu thu hồi trong bảng `material_returns`. */
export type RecoveryReturnStatus =
  | 'PENDING_PROCESSING'
  | 'COMPLETED'
  | 'CANCELLED';

/**
 * Bảng ánh xạ trạng thái phiếu thu hồi -> nhãn tiếng Việt + tone badge.
 *
 * - `PENDING_PROCESSING` -> **"Thu hồi"** (phiếu vừa ghi nhận, chờ xử lý)
 * - `COMPLETED`         -> "Hoàn thành"
 * - `CANCELLED`         -> "Đã hủy"
 *
 * `tone` dùng đúng bảng màu `.badge-*` có sẵn trong `styles.css`.
 */
export const RECOVERY_RETURN_STATUS_LABELS: Record<
  RecoveryReturnStatus,
  { label: string; tone: 'green' | 'orange' | 'red' | 'blue' | 'gray' }
> = {
  PENDING_PROCESSING: { label: 'Thu hồi', tone: 'orange' },
  COMPLETED: { label: 'Hoàn thành', tone: 'green' },
  CANCELLED: { label: 'Đã hủy', tone: 'red' },
};

/**
 * Chuẩn hóa trạng thái phiếu thu hồi về mã đã biết.
 *
 * - `COMPLETED` / `DONE` -> `COMPLETED`
 * - `CANCELLED` / `REJECTED` -> `CANCELLED`
 * - `PENDING_PROCESSING` / `PENDING` / `IN_PROGRESS` -> `PENDING_PROCESSING`
 * - rỗng / lạ -> `null` (KHÔNG bịa)
 */
export function normalizeRecoveryReturnStatus(
  value: unknown,
): RecoveryReturnStatus | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'COMPLETED' || upper === 'DONE') return 'COMPLETED';
  if (upper === 'CANCELLED' || upper === 'REJECTED') return 'CANCELLED';
  if (
    upper === 'PENDING_PROCESSING' ||
    upper === 'PENDING' ||
    upper === 'IN_PROGRESS'
  ) {
    return 'PENDING_PROCESSING';
  }
  return null;
}

/**
 * Nhãn hiển thị của trạng thái phiếu thu hồi.
 *
 * @param value Trạng thái thô từ BE (`material_returns.status`).
 * @returns Nhãn tiếng Việt, hoặc `null` nếu trạng thái không xác định
 *          (caller tự fallback — KHÔNG hiển thị mã thô cho kế toán).
 */
export function recoveryReturnStatusLabel(value: unknown): string | null {
  const normalized = normalizeRecoveryReturnStatus(value);
  if (!normalized) return null;
  return RECOVERY_RETURN_STATUS_LABELS[normalized].label;
}

/**
 * Nhãn + tone đầy đủ của trạng thái phiếu thu hồi.
 * Trả `null` khi trạng thái không xác định.
 */
export function recoveryReturnStatusDisplay(
  value: unknown,
): { label: string; tone: 'green' | 'orange' | 'red' | 'blue' | 'gray' } | null {
  const normalized = normalizeRecoveryReturnStatus(value);
  if (!normalized) return null;
  return RECOVERY_RETURN_STATUS_LABELS[normalized];
}

/**
 * Danh sách trạng thái phiếu thu hồi cho DROPDOWN LỌC.
 *
 * Dùng ở Bảng kê phiếu nhập kho + Nhật ký hoạt động để kế toán lọc nhanh
 * "Thu hồi" / "Hoàn thành" / "Đã hủy" — nhãn **đồng bộ** với cột TRẠNG THÁI
 * (BA 2026-11-29 lần 3): cùng một nguồn sự thật, không lệch nhau.
 */
export const RECOVERY_RETURN_STATUS_OPTIONS: ReadonlyArray<{
  value: RecoveryReturnStatus;
  label: string;
}> = [
  { value: 'PENDING_PROCESSING', label: 'Thu hồi' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];
