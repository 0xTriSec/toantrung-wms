/**
 * Vòng đời phiếu nhập kho theo định hướng BA (phiếu nhập = hoạt động đặt mua hàng):
 *
 *   DRAFT (Nháp - Kế toán kho tạo đơn mua)
 *     -> ORDERED (NCC đã nhận đơn)
 *       -> DELIVERING (NCC giao hàng / Kho kiểm tra)
 *         -> CONFIRMED (Nhập kho thành công - tự ghi tăng tồn)
 *
 * Luật nghiệp vụ:
 * - Chỉ CONFIRMED mới ghi tăng tồn (postInbound trong Inventory Core).
 * - Chưa đủ số lượng / chất lượng chưa đạt -> vẫn ở trạng thái nháp (DRAFT/ORDERED/DELIVERING),
 *   KHÔNG được ghi tồn. Kho kiểm tra tại kho ghi kết quả kiểm đếm + chất lượng.
 * - CANCELLED: hủy ở mọi trạng thái (KTT hủy cả phiếu đã ghi sổ thì tự đảo tồn).
 *
 * BE lưu trạng thái ở cột String `goods_receipt_notes.status` nên không cần
 * đổi kiểu cột DB. PENDING là giá trị legacy của migration cũ, coi như DRAFT.
 */
export const INBOUND_STATUSES = [
  'DRAFT',
  'ORDERED',
  'DELIVERING',
  'CONFIRMED',
  'CANCELLED',
] as const;

export type InboundStatus = (typeof INBOUND_STATUSES)[number];

/** Trạng thái lưu kho thực tế trong DB (PENDING = legacy, coi như DRAFT). */
export type InboundPersistedStatus =
  | InboundStatus
  | 'PENDING'
  | string;

/** Chuẩn hóa trạng thái DB về trạng thái nghiệp vụ. */
export function normalizeInboundStatus(
  status: InboundPersistedStatus | null | undefined,
): InboundStatus {
  const value = (status ?? '').trim().toUpperCase();
  if (value === 'ORDERED' || value === 'DELIVERING') return value;
  if (value === 'CONFIRMED') return 'CONFIRMED';
  if (value === 'CANCELLED') return 'CANCELLED';
  // DRAFT, PENDING (legacy) và mọi giá trị lạ -> nháp an toàn.
  return 'DRAFT';
}

/** Trạng thái mà người dùng được sửa nội dung phiếu (đơn mua). */
export function isEditableInboundStatus(
  status: InboundPersistedStatus | null | undefined,
): boolean {
  return normalizeInboundStatus(status) === 'DRAFT';
}

/** Trạng thái đã ghi tồn (không sửa nội dung nữa). */
export function isPostedInboundStatus(
  status: InboundPersistedStatus | null | undefined,
): boolean {
  return normalizeInboundStatus(status) === 'CONFIRMED';
}

/**
 * Chuỗi chuyển trạng thái hợp lệ (chuyển tới `to` từ trạng thái `from`).
 * Dùng để BE chặn chuyển trạng thái sai quy trình và FE hiển thị nút hành động.
 *
 * - DRAFT -> ORDERED : NCC nhận đơn (kế toán kho gửi đơn, NCC xác nhận nhận).
 * - ORDERED -> DELIVERING : NCC giao hàng, kho bắt đầu kiểm tra.
 * - DELIVERING -> CONFIRMED : Nhập kho thành công (kho kiểm tra xong, đủ SL + QC đạt).
 * - DELIVERING -> ORDERED : Hàng chưa đủ SL / QC chưa đạt -> trả về nháp để xử lý tiếp.
 * - DRAFT/ORDERED/DELIVERING -> CANCELLED : hủy phiếu.
 */
export const INBOUND_TRANSITIONS: Record<
  InboundStatus,
  readonly InboundStatus[]
> = {
  DRAFT: ['ORDERED', 'CANCELLED'],
  ORDERED: ['DELIVERING', 'DRAFT', 'CANCELLED'],
  DELIVERING: ['CONFIRMED', 'ORDERED', 'CANCELLED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
};

export function canTransitionInboundStatus(
  from: InboundPersistedStatus | null | undefined,
  to: InboundStatus,
): boolean {
  const current = normalizeInboundStatus(from);
  return INBOUND_TRANSITIONS[current].includes(to);
}

/** Nhãn tiếng Việt hiển thị trên UI. */
export const INBOUND_STATUS_LABELS: Record<InboundStatus, string> = {
  DRAFT: 'Nháp',
  ORDERED: 'NCC đã nhận đơn',
  DELIVERING: 'NCC giao hàng / Kho kiểm tra',
  CONFIRMED: 'Nhập kho thành công',
  CANCELLED: 'Đã hủy',
};

/** Màu tag theo trạng thái. */
export const INBOUND_STATUS_COLORS: Record<InboundStatus, string> = {
  DRAFT: 'default',
  ORDERED: 'processing',
  DELIVERING: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'error',
};
