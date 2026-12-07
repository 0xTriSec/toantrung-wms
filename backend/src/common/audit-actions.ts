/**
 * Mã hành động ghi vào `audit_logs.action` — nguồn sự thật DUY NHẤT cho BE + FE.
 *
 * Vì sao cần file riêng (BA 2026-12-06, H2):
 * - Câu 17 của BA: "Tách `INBOUND_UPDATE`. Có. Thêm mã `INBOUND_STATUS_CHANGE`
 *   cho hành động chuyển trạng thái; **bản ghi cũ giữ nguyên**, bộ lọc coi cả hai."
 * - Trước đây hành động "sửa nội dung phiếu" và "chuyển trạng thái phiếu" đều ghi
 *   `INBOUND_UPDATE` → kế toán đọc nhật ký **không phân biệt được** hai việc này.
 * - Tách thành `INBOUND_STATUS_CHANGE` giúp (a) lọc chính xác trong Nhật ký hoạt động,
 *   (b) tab "Lịch sử hoạt động" trong chi tiết phiếu hiển thị đúng từng bước.
 *
 * QUY TẮC TƯƠNG THÍCH NGƯỢC:
 * - Bản ghi CŨ (`INBOUND_UPDATE`) **giữ nguyên** trong DB, không migrate.
 * - Bộ lọc `INBOUND` ở FE phải khớp **CẢ HAI** (`INBOUND_UPDATE` + `INBOUND_STATUS_CHANGE`).
 */

/** Nhóm hành động phiếu nhập. */
export const INBOUND_AUDIT_ACTIONS = {
  /** Tạo phiếu nhập nháp. */
  CREATE: 'INBOUND_CREATE',
  /** Sửa NỘI DUNG phiếu nháp (mã, ngày, dòng vật tư...). */
  UPDATE: 'INBOUND_UPDATE',
  /** CHUYỂN TRẠNG THÁI phiếu (DRAFT -> ORDERED -> DELIVERING -> CANCELLED). */
  STATUS_CHANGE: 'INBOUND_STATUS_CHANGE',
  /** Xác nhận nhập kho (ghi tăng tồn). */
  CONFIRM: 'INBOUND_CONFIRM',
  /** Hủy phiếu nhập. */
  CANCEL: 'INBOUND_CANCEL',
} as const;

export type InboundAuditAction =
  (typeof INBOUND_AUDIT_ACTIONS)[keyof typeof INBOUND_AUDIT_ACTIONS];

/**
 * Mọi hành động của phiếu nhập — dùng cho bộ lọc "tất cả phiếu nhập".
 * Gồm cả `INBOUND_UPDATE` (bản ghi cũ) và `INBOUND_STATUS_CHANGE` (mới).
 */
export const ALL_INBOUND_AUDIT_ACTIONS: readonly string[] = Object.values(
  INBOUND_AUDIT_ACTIONS,
);

/**
 * Nhóm hành động phiếu xuất — dùng cho bộ lọc "tất cả phiếu xuất".
 */
export const ALL_OUTBOUND_AUDIT_ACTIONS: readonly string[] = [
  'OUTBOUND_CREATE',
  'OUTBOUND_UPDATE',
  'OUTBOUND_APPROVE',
  'OUTBOUND_CONFIRM',
  'OUTBOUND_CANCEL',
  'OUTBOUND_REJECT',
];

/**
 * Nhóm hành động phiếu thu hồi.
 */
export const ALL_RECOVERY_AUDIT_ACTIONS: readonly string[] = [
  'RECOVERY_RETURN_CREATE',
  'RECOVERY_RETURN_UPDATE',
  'RECOVERY_RETURN_CANCEL',
];

/**
 * Nhóm hành động đợt kiểm kê.
 */
export const ALL_STOCKTAKE_AUDIT_ACTIONS: readonly string[] = [
  'STOCKTAKE_CREATE',
  'STOCKTAKE_COUNT',
  'STOCKTAKE_SUBMIT',
  'STOCKTAKE_APPROVE',
  'STOCKTAKE_CANCEL',
];
