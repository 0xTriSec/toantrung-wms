/**
 * NGUỒN SỰ THẬT DUY NHẤT cho cột "Trạng thái" của Nhật ký nhập – xuất.
 *
 * Yêu cầu BA (2026-11-27): cột "Trạng thái" ở `/inventory/journal` trước đây
 * hiện nhãn chung "Đã ghi sổ" cho mọi dòng. Nay phải đồng bộ với đúng trạng
 * thái vòng đời của phiếu gốc, giống hệt hai màn hình nguồn:
 *
 *   Phiếu NHẬP (Bảng kê phiếu nhập — `/inbound-voucher`):
 *     Nháp · NCC đã nhận đơn · Chờ kiểm nhận · Đã ghi nhận · Hoàn thành · Đã hủy
 *
 *   Phiếu XUẤT (Danh sách phiếu xuất — `/outbound`):
 *     Nháp · Đã duyệt · Hoàn thành · Đã hủy
 *
 * NGUYÊN TẮC AN TOÀN (quan trọng):
 * - KHÔNG đổi API/BE. Trạng thái đọc từ trường `sourceStatus` mà BE trả kèm
 *   (được join từ `goods_receipt_notes.status` / `goods_issue_notes.status` /
 *   `material_returns.status` trong cùng snapshot sổ cái).
 * - Hàm ánh xạ là HÀM THUẦN, không gọi mạng, không side-effect.
 * - Trạng thái lạ/không xác định -> fallback an toàn, KHÔNG ném lỗi, KHÔNG
 *   làm hỏng cột dữ liệu. Luôn hiển thị được một nhãn hợp lệ.
 * - `null` (bút toán không gắn phiếu gốc: tồn đầu kỳ, import Excel legacy)
 *   -> nhãn trung tính, KHÔNG bịa trạng thái phiếu.
 */

import { inboundStatusLabel, normalizeInboundStatus } from '../inbound-voucher/inboundLifecycle';
import {
  recoveryReturnStatusDisplay,
  recoveryReturnStatusLabel,
} from '../inbound-voucher/recoveryReturnStatus';

/** Loại nguồn của dòng sổ cái (khớp với `sourceType` do BE trả về). */
export type JournalSourceType = 'RECEIPT' | 'ISSUE' | 'RETURN' | 'LEDGER';

/**
 * Nhãn + màu hiển thị cho cột "Trạng thái" của Nhật ký nhập – xuất.
 * `tone` dùng đúng bảng màu `.badge-*` đã có sẵn trong `styles.css`.
 */
export interface JournalStatusDisplay {
  /** Nhãn tiếng Việt hiển thị trên UI. */
  label: string;
  /** Tone của badge: green/orange/red/blue/gray. */
  tone: 'green' | 'orange' | 'red' | 'blue' | 'gray';
  /** true khi nhãn được suy ra từ dữ liệu chứ không phải trạng thái phiếu thật. */
  fallback: boolean;
}

const NEUTRAL: JournalStatusDisplay = { label: 'Đã ghi sổ', tone: 'green', fallback: true };

/** Nhãn trung tính cho dòng sổ cái không gắn với phiếu gốc nào. */
const UNLINKED: JournalStatusDisplay = { label: 'Đã ghi sổ', tone: 'gray', fallback: true };

/**
 * Chuẩn hóa trạng thái phiếu xuất về 5 nhãn chuẩn của `/outbound`:
 * DRAFT -> Nháp, APPROVED -> Đã duyệt, CONFIRMED -> Hoàn thành,
 * CANCELLED -> Đã hủy, REJECTED -> Đã từ chối (Giám đốc từ chối phiếu).
 *
 * Mirror đúng `STATUS` trong `OutboundList.tsx` (nguồn sự thật của màn hình
 * Danh sách phiếu xuất) để hai nơi không lệch nhãn.
 */
export function outboundJournalStatusLabel(status: string | null | undefined): string {
  const value = (status ?? '').trim().toUpperCase();
  if (value === 'APPROVED') return 'Đã duyệt';
  if (value === 'CONFIRMED' || value === 'COMPLETED') return 'Hoàn thành';
  if (value === 'CANCELLED') return 'Đã hủy';
  if (value === 'REJECTED') return 'Đã từ chối';
  // DRAFT + mọi giá trị lạ -> Nháp (an toàn, giống luật của màn hình nguồn).
  return 'Nháp';
}

/**
 * Trạng thái hiển thị cho PHIẾU NHẬP.
 *
 * - DRAFT    -> Nháp
 * - ORDERED  -> NCC đã nhận đơn
 * - DELIVERING -> Chờ kiểm nhận
 * - CONFIRMED -> Đã ghi nhận (thiếu lô/QC) hoặc Hoàn thành (đủ lô + người xác nhận)
 * - CANCELLED -> Đã hủy
 *
 * Quy tắc "Đã ghi nhận" vs "Hoàn thành" giống hệt `resolveApiLineDisplayStatus`
 * của Bảng kê phiếu nhập: CONFIRMED chỉ thành "Hoàn thành" khi dòng đã có mã
 * lô VÀ phiếu có người xác nhận; còn lại là "Đã ghi nhận".
 */
export function inboundJournalStatusDisplay(
  status: string | null | undefined,
  opts: { hasLot: boolean; confirmedBy?: string | null },
): JournalStatusDisplay {
  const current = normalizeInboundStatus(status);
  if (current === 'CANCELLED') return { label: 'Đã hủy', tone: 'red', fallback: false };
  if (current === 'ORDERED') return { label: 'NCC đã nhận đơn', tone: 'blue', fallback: false };
  if (current === 'DELIVERING') return { label: 'Chờ kiểm nhận', tone: 'orange', fallback: false };
  if (current === 'CONFIRMED') {
    const complete = opts.hasLot && Boolean(opts.confirmedBy);
    return complete
      ? { label: 'Hoàn thành', tone: 'green', fallback: false }
      : { label: 'Đã ghi nhận', tone: 'blue', fallback: false };
  }
  return { label: 'Nháp', tone: 'gray', fallback: false };
}

/**
 * Trạng thái hiển thị cho PHIẾU XUẤT.
 * - DRAFT -> Nháp, APPROVED -> Đã duyệt, CONFIRMED -> Hoàn thành, CANCELLED -> Đã hủy
 */
export function outboundJournalStatusDisplay(
  status: string | null | undefined,
): JournalStatusDisplay {
  const label = outboundJournalStatusLabel(status);
  const tone: JournalStatusDisplay['tone'] =
    label === 'Hoàn thành' ? 'green'
      : label === 'Đã duyệt' ? 'blue'
        : label === 'Đã hủy' ? 'red'
          : label === 'Đã từ chối' ? 'orange'
            : 'gray';
  return { label, tone, fallback: false };
}

/**
 * Hàm ánh xạ CHÍNH dùng cho cột "Trạng thái" của Nhật ký nhập – xuất.
 *
 * @param sourceType  Loại nguồn do BE trả về: RECEIPT (nhập) / ISSUE (xuất) /
 *                    RETURN (thu hồi) / LEDGER (không gắn phiếu).
 * @param sourceStatus Trạng thái vòng đời của phiếu gốc (có thể null).
 * @param hasLot      Dòng sổ cái có mã lô hay không (quyết định Đã ghi nhận/Hoàn thành).
 * @param confirmedBy Người xác nhận phiếu nhập gốc (có thể null).
 */
export function resolveJournalStatusDisplay(input: {
  sourceType?: string | null;
  sourceStatus?: string | null;
  hasLot?: boolean;
  confirmedBy?: string | null;
}): JournalStatusDisplay {
  const sourceType = (input.sourceType ?? '').trim().toUpperCase();
  const sourceStatus = input.sourceStatus ?? null;

  if (sourceType === 'RECEIPT') {
    return inboundJournalStatusDisplay(sourceStatus, {
      hasLot: Boolean(input.hasLot),
      confirmedBy: input.confirmedBy,
    });
  }
  if (sourceType === 'ISSUE') {
    return outboundJournalStatusDisplay(sourceStatus);
  }
  if (sourceType === 'RETURN') {
    // Phiếu THU HỒI (bảng `material_returns`): dùng CHUNG nhãn với Bảng kê
    // phiếu nhập kho + Nhật ký hoạt động qua `recoveryReturnStatus.ts` ->
    // `PENDING_PROCESSING` hiển thị "Thu hồi" thay vì mã thô của DB.
    const raw = (sourceStatus ?? '').trim();
    if (!raw) return UNLINKED;
    const display = recoveryReturnStatusDisplay(raw);
    if (display) {
      return { label: display.label, tone: display.tone, fallback: false };
    }
    // Trạng thái lạ -> nhãn trung tính an toàn, KHÔNG hiển thị mã thô.
    return { ...NEUTRAL, fallback: true };
  }

  // LEDGER / không xác định: không gắn phiếu gốc -> nhãn trung tính, không bịa.
  if (sourceStatus) {
    // Trường hợp lạ: có trạng thái nhưng không rõ loại phiếu -> hiển thị an toàn.
    return { ...NEUTRAL, fallback: true };
  }
  return UNLINKED;
}

/** Nhãn ngắn dùng cho tiêu đề cột + mô tả modal chi tiết. */
export function journalStatusLabel(input: {
  sourceType?: string | null;
  sourceStatus?: string | null;
  hasLot?: boolean;
  confirmedBy?: string | null;
}): string {
  return resolveJournalStatusDisplay(input).label;
}

/**
 * Nhãn trạng thái PHIẾU THU HỒI — re-export từ nguồn sự thật chung
 * (`recoveryReturnStatus.ts`) để Bảng kê phiếu nhập kho + Nhật ký hoạt động
 * dùng CHUNG với Nhật ký Nhập – Xuất, không lệch nhãn giữa các màn hình.
 */
export { recoveryReturnStatusLabel, recoveryReturnStatusDisplay };

/** Nhãn vòng đời đầy đủ của phiếu nhập (dùng cho tiêu đề/tooltip nếu cần). */
export function inboundLifecycleLabel(status: string | null | undefined): string {
  return inboundStatusLabel(status);
}
