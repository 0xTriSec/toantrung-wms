/**
 * H4 (BA 2026-12-06): chuẩn tình trạng vật tư thu hồi.
 *
 * CHUẨN DUY NHẤT (BA chốt ở câu 13):
 *   `usable`  — Dùng được  -> DUY NHẤT đủ điều kiện tái sử dụng.
 *   `repair`  — Cần sửa    -> gửi bảo hành/sửa, KHÔNG gợi ý xuất kho.
 *   `discard` — Loại bỏ    -> loại bỏ, KHÔNG gợi ý xuất kho.
 *
 * BUG LỊCH SỬ (đã sửa ở H4):
 *   `recovery.dto.ts` chỉ cho `usable|repair|discard` và `recovery.service.ts`
 *   ghi DB đúng 3 giá trị này, NHƯNG adapter AI lọc
 *   `TOT|TAI_SU_DUNG|GOOD` (mã tiếng Việt kiểu cũ) -> KHÔNG mã nào giao được
 *   hai chiều -> `listReusableRecovered` luôn trả `condition = 'CHUA_QC'`.
 *
 * Hàm `normalizeRecoveryCondition` ở đây là nguồn sự thật DUY NHẤT, dùng
 * chung cho cả BE lẫn FE (qua response) để không tái diễn mâu thuẫn.
 */

/** Tình trạng vật tư thu hồi hợp lệ — khớp DTO `recovery.dto.ts`. */
export const RECOVERY_CONDITIONS = ['usable', 'repair', 'discard'] as const;

export type RecoveryCondition = (typeof RECOVERY_CONDITIONS)[number];

/** Tình trạng khi vật tư chưa được kiểm tra/chưa có phiếu thu hồi. */
export const RECOVERY_CONDITION_UNKNOWN = 'CHUA_QC';

/**
 * Chuẩn hóa mọi biến thể tình trạng về giá trị chuẩn.
 *
 * Nhận cả mã tiếng Việt kiểu cũ (`TOT`, `TAI_SU_DUNG`, `GOOD`) để dữ liệu
 * cũ (nếu có) vẫn được hiểu đúng — nhưng ưu tiên bộ chuẩn mới.
 */
export function normalizeRecoveryCondition(value: unknown): RecoveryCondition | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toUpperCase();
  if (!raw) return null;
  switch (raw) {
    case 'USABLE':
    case 'TOT':
    case 'TAI_SU_DUNG':
    case 'GOOD':
    case 'DUNG_DUOC':
      return 'usable';
    case 'REPAIR':
    case 'CAN_SUA':
    case 'BROKEN':
    case 'DAMAGED':
      return 'repair';
    case 'DISCARD':
    case 'LOAI_BO':
    case 'SCRAP':
      return 'discard';
    default:
      return null;
  }
}

/**
 * Vật tư thu hồi có đủ điều kiện tái sử dụng để gợi ý xuất kho không?
 *
 * BA chốt (câu 13): CHỈ `usable` đủ điều kiện. `repair` / `discard` thì không.
 */
export function isReusableCondition(value: unknown): boolean {
  return normalizeRecoveryCondition(value) === 'usable';
}

/** Nhãn tiếng Việt cho tình trạng vật tư thu hồi. */
export const RECOVERY_CONDITION_LABELS: Record<RecoveryCondition, string> = {
  usable: 'Dùng được',
  repair: 'Cần sửa',
  discard: 'Loại bỏ',
};

/** Nhãn hiển thị khi chưa biết tình trạng. */
export const RECOVERY_CONDITION_UNKNOWN_LABEL = 'Chưa kiểm tra';
