/**
 * BA 2026-11-30 — Nhật ký Nhập–Xuất: bộ lọc "Loại nghiệp vụ" theo 5 nhóm
 * NGHIỆP VỤ NHẬP do BA chốt. Không đổi schema DB / API contract: chỉ suy từ
 * các field có sẵn trong dòng sổ cái (sourceType, transactionType, partnerCode,
 * projectCode, description).
 *
 * Nguyên tắc phân loại (theo thứ tự ưu tiên, khớp đầu tiên thắng):
 *   1. RETURN                                  -> Nhập thu hồi
 *   2. diễn giải "bảo hành"/"thay thế"         -> Nhập bảo hành thay thế
 *   3. diễn giải "thành phẩm"/"sản phẩm"       -> Nhập thành phẩm
 *   4. IN + có NCC (partnerCode)               -> Nhập mua (kể cả mua cho CT)
 *   5. còn lại                                 -> Nhập khác
 *
 * LƯU Ý: OUT (xuất kho) không phải nghiệp vụ NHẬP. Khi chọn một nhóm ở dropdown
 * chỉ các dòng NHẬP tương ứng được trả về — đúng ý BA liệt kê 5 nhóm nhập.
 */
export type InboundOperationGroup =
  | 'all'
  | 'PURCHASE'
  | 'FINISHED'
  | 'WARRANTY'
  | 'RETURN'
  | 'OTHER';

export interface OperationCandidates {
  transactionType?: string;
  sourceType?: string;
  partnerCode?: string | null;
  projectCode?: string | null;
  description?: string | null;
}

export const INBOUND_OPERATION_OPTIONS: ReadonlyArray<{
  value: Exclude<InboundOperationGroup, 'all'>;
  label: string;
}> = [
  { value: 'PURCHASE', label: 'Nhập mua' },
  { value: 'FINISHED', label: 'Nhập thành phẩm' },
  { value: 'WARRANTY', label: 'Nhập bảo hành thay thế' },
  { value: 'RETURN', label: 'Nhập thu hồi' },
  { value: 'OTHER', label: 'Nhập khác' },
];

function lower(value: string | null | undefined): string {
  return (value ?? '').toLocaleLowerCase('vi').trim();
}

/** Trả về nhóm NHẬP của một dòng sổ cái, hoặc null nếu dòng đó không phải nhập. */
export function classifyInboundOperation(
  row: OperationCandidates,
): Exclude<InboundOperationGroup, 'all'> | null {
  const tx = lower(row.transactionType);
  const note = lower(row.description);
  if (tx === 'return' || tx === 'project_return') return 'RETURN';
  if (
    tx !== 'in' &&
    tx !== 'reverse_in' &&
    tx !== 'purchase' &&
    tx !== 'purchase_receipt' &&
    tx !== 'receipt'
  ) {
    // Các mã xuất (OUT/ISSUE/PROJECT_ISSUE/WARRANTY_ISSUE...) không phải
    // nghiệp vụ NHẬP; BA chỉ liệt kê 5 nhóm nhập.
    return null;
  }
  if (note.includes('bảo hành') || note.includes('bao hanh') || note.includes('thay thế') || note.includes('thay the')) return 'WARRANTY';
  if (note.includes('thành phẩm') || note.includes('thanh pham') || note.includes('sản phẩm') || note.includes('san pham')) return 'FINISHED';
  // Chỉ xếp vào Nhập mua SAU khi đã loại trừ bảo hành/thành phẩm:
  // nhiều phiếu nhập có NCC nhưng diễn giải ghi rõ "nhập bảo hành",
  // "chuẩn bị bảo hành" — ưu tiên NCC ở đây sẽ làm lọc "Nhập bảo hành thay thế"
  // trả về 0 dòng (BA 2026-11-30 phản ánh).
  if (row.partnerCode?.trim()) return 'PURCHASE';
  if (tx === 'purchase' || tx === 'purchase_receipt' || tx === 'receipt') return 'PURCHASE';
  return 'OTHER';
}

export function matchesInboundOperation(
  row: OperationCandidates,
  group: InboundOperationGroup,
): boolean {
  if (group === 'all') return true;
  return classifyInboundOperation(row) === group;
}
