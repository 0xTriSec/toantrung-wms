/**
 * Mã hành động ghi vào `audit_logs.action` — nguồn sự thật DUY NHẤT cho FE.
 *
 * Khớp 1-1 với `backend/src/common/audit-actions.ts` (H2 — BA 2026-12-06).
 *
 * Vì sao cần file riêng ở FE:
 * - Bộ lọc Nhật ký hoạt động phải khớp CẢ bản ghi cũ (`INBOUND_UPDATE`) lẫn
 *   bản ghi mới (`INBOUND_STATUS_CHANGE`) — viết tay ở nhiều nơi dễ sót.
 * - Tab "Lịch sử hoạt động" trong chi tiết phiếu nhập/xuất cần biết chính xác
 *   các hành động nào thuộc nhóm nghiệp vụ tương ứng.
 */

/** Hành động của phiếu nhập. */
export const INBOUND_AUDIT_ACTIONS = {
  CREATE: "INBOUND_CREATE",
  /** Sửa nội dung phiếu nháp. */
  UPDATE: "INBOUND_UPDATE",
  /** Chuyển trạng thái phiếu (H2 — tách khỏi UPDATE). */
  STATUS_CHANGE: "INBOUND_STATUS_CHANGE",
  /** Xác nhận nhập kho (ghi tăng tồn). */
  CONFIRM: "INBOUND_CONFIRM",
  /** Hủy phiếu nhập. */
  CANCEL: "INBOUND_CANCEL",
} as const;

/**
 * Mọi hành động phiếu nhập — dùng cho bộ lọc "tất cả phiếu nhập".
 * Gồm cả `INBOUND_UPDATE` (bản ghi cũ) và `INBOUND_STATUS_CHANGE` (mới).
 */
export const ALL_INBOUND_AUDIT_ACTIONS: readonly string[] = Object.values(
  INBOUND_AUDIT_ACTIONS,
);

export const ALL_OUTBOUND_AUDIT_ACTIONS: readonly string[] = [
  "OUTBOUND_CREATE",
  "OUTBOUND_UPDATE",
  "OUTBOUND_APPROVE",
  "OUTBOUND_CONFIRM",
  "OUTBOUND_CANCEL",
  "OUTBOUND_REJECT",
];

export const ALL_RECOVERY_AUDIT_ACTIONS: readonly string[] = [
  "RECOVERY_RETURN_CREATE",
  "RECOVERY_RETURN_UPDATE",
  "RECOVERY_RETURN_CANCEL",
];

export const ALL_STOCKTAKE_AUDIT_ACTIONS: readonly string[] = [
  "STOCKTAKE_CREATE",
  "STOCKTAKE_COUNT",
  "STOCKTAKE_SUBMIT",
  "STOCKTAKE_APPROVE",
  "STOCKTAKE_CANCEL",
];

/** Nhóm hành động mà API `/audit-logs` hiểu (`actionGroup`). */
export type AuditActionGroup =
  | "inbound"
  | "outbound"
  | "recovery"
  | "stocktake";

/** Nhãn tiếng Việt của từng nhóm, dùng cho dropdown bộ lọc. */
export const AUDIT_ACTION_GROUP_LABELS: Record<AuditActionGroup, string> = {
  inbound: "Lệnh nhập",
  outbound: "Lệnh xuất",
  recovery: "Phiếu thu hồi",
  stocktake: "Kiểm kê",
};

/**
 * Nhãn tiếng Việt cho hành động CHUYỂN TRẠNG THÁI (H2).
 *
 * Dùng ở tab "Lịch sử hoạt động" và cột "Lý do" của Nhật ký hoạt động.
 */
export const INBOUND_STATUS_CHANGE_REASON: Record<string, string> = {
  DRAFT: "Nháp",
  ORDERED: "NCC đã nhận đơn",
  DELIVERING: "NCC giao hàng / Kho kiểm tra",
  CONFIRMED: "Nhập kho thành công",
  CANCELLED: "Đã hủy",
};
