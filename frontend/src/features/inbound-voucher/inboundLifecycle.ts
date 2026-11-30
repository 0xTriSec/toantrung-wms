/**
 * Vòng đời phiếu nhập kho (mirror của backend/src/modules/inbound-voucher/inbound-voucher.status.ts).
 *
 *   DRAFT (Nháp - kế toán kho tạo đơn mua)
 *     -> ORDERED (NCC đã nhận đơn)
 *       -> DELIVERING (NCC giao hàng / Kho kiểm tra)
 *         -> CONFIRMED (Nhập kho thành công - tự ghi tăng tồn)
 *
 * Luật nghiệp vụ (BA 2026-11-22):
 * - Chỉ CONFIRMED mới ghi tăng tồn.
 * - Chưa đủ số lượng / chất lượng chưa đạt -> vẫn ở trạng thái nháp,
 *   không ghi tồn. Kho kiểm tra ghi kết quả tại kho.
 * - CANCELLED: hủy ở mọi trạng thái.
 */
export const INBOUND_STATUSES = [
  'DRAFT',
  'ORDERED',
  'DELIVERING',
  'CONFIRMED',
  'CANCELLED',
] as const;

export type InboundStatus = (typeof INBOUND_STATUSES)[number];

export function normalizeInboundStatus(
  status: string | null | undefined,
): InboundStatus {
  const value = (status ?? '').trim().toUpperCase();
  if (value === 'ORDERED' || value === 'DELIVERING') return value;
  if (value === 'CONFIRMED') return 'CONFIRMED';
  if (value === 'CANCELLED') return 'CANCELLED';
  return 'DRAFT';
}

export function isEditableInboundStatus(status: string | null | undefined): boolean {
  return normalizeInboundStatus(status) === 'DRAFT';
}

export function isPostedInboundStatus(status: string | null | undefined): boolean {
  return normalizeInboundStatus(status) === 'CONFIRMED';
}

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
  from: string | null | undefined,
  to: InboundStatus,
): boolean {
  return INBOUND_TRANSITIONS[normalizeInboundStatus(from)].includes(to);
}

export const INBOUND_STATUS_LABELS: Record<InboundStatus, string> = {
  DRAFT: 'Nháp',
  ORDERED: 'NCC đã nhận đơn',
  DELIVERING: 'NCC giao hàng / Kho kiểm tra',
  CONFIRMED: 'Nhập kho thành công',
  CANCELLED: 'Đã hủy',
};

export const INBOUND_STATUS_COLORS: Record<InboundStatus, string> = {
  DRAFT: 'default',
  ORDERED: 'processing',
  DELIVERING: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'error',
};

/**
 * Nhãn hiển thị rút gọn cho bảng kê.
 * - DRAFT -> Nháp, ORDERED -> NCC đã nhận đơn, DELIVERING -> Chờ kiểm nhận,
 *   CONFIRMED -> Nhập kho thành công, CANCELLED -> Đã hủy.
 */
export function inboundStatusLabel(status: string | null | undefined): string {
  const current = normalizeInboundStatus(status);
  if (current === 'DELIVERING') return 'Chờ kiểm nhận';
  return INBOUND_STATUS_LABELS[current];
}

export function inboundStatusColor(status: string | null | undefined): string {
  return INBOUND_STATUS_COLORS[normalizeInboundStatus(status)];
}

/**
 * Hành động tiếp theo cho phiếu đang ở trạng thái `status`, dùng cho bảng kê.
 * Tách vai rõ để hết "ma trận" (phía KHO/KTT chỉ Gửi NCC + Xác nhận nhập kho):
 * - DRAFT      : Kho "Gửi NCC nhận đơn" -> ORDERED
 * - ORDERED    : Chờ NCC giao hàng — KHO KHÔNG có nút (NCC bấm "Giao hàng"
 *                bên cổng NCC -> DELIVERING). Trả [] để bảng kho không hiện nút bấm hộ.
 * - DELIVERING : BA 2026-11-30 — "Xác nhận" -> CONFIRMED (ghi tồn, KHÔNG kiểm đếm SL);
 *                "Trả về nháp" -> ORDERED vẫn giữ ở màn hình receiving legacy.
 */
export interface InboundNextAction {
  label: string;
  status: InboundStatus;
  danger?: boolean;
}

export function nextInboundActions(
  status: string | null | undefined,
): InboundNextAction[] {
  const current = normalizeInboundStatus(status);
  switch (current) {
    case 'DRAFT':
      return [{ label: 'Gửi NCC nhận đơn', status: 'ORDERED' }];
    case 'ORDERED':
      return [];
    case 'DELIVERING':
      return [
        { label: 'Nhập kho thành công', status: 'CONFIRMED' },
        { label: 'Trả về nháp', status: 'ORDERED', danger: true },
      ];
    default:
      return [];
  }
}
