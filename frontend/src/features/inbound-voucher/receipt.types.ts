
export type ReceiptStatus =
  | 'recorded'
  | 'completed'
  | 'draft'
  | 'cancelled';

/** Trạng thái lưu kho (persist) — BE + localStorage chỉ có 3 giá trị này. */
export type PersistedReceiptStatus = 'draft' | 'recorded' | 'cancelled';

/**
 * Phân biệt 4 nhãn hiển thị của phiếu nhập — KHÔNG đổi API/BE.
 * BE thật chỉ có DRAFT / CONFIRMED / CANCELLED (+ PENDING legacy = DRAFT).
 * - Nháp: DRAFT/PENDING, chưa ghi sổ.
 * - Đã ghi nhận: CONFIRMED nhưng chưa đủ lô/QC (thiếu mã lô, chưa đếm đủ, QC chưa đạt).
 * - Hoàn thành: CONFIRMED + đủ mã lô + đếm đủ + QC đạt (suy ra từ dữ liệu, không thêm status BE).
 * - Đã hủy: CANCELLED.
 */
export function isPostedReceiptStatus(status: ReceiptStatus): boolean {
  return status === 'recorded' || status === 'completed';
}

export function resolveApiLineDisplayStatus(
  apiStatus: 'DRAFT' | 'ORDERED' | 'DELIVERING' | 'CONFIRMED' | 'CANCELLED' | 'PENDING' | string,
  opts: { hasLot: boolean; confirmedBy?: string | null },
): ReceiptStatus {
  if (apiStatus === 'CANCELLED') return 'cancelled';
  if (apiStatus === 'CONFIRMED') {
    return opts.hasLot && Boolean(opts.confirmedBy) ? 'completed' : 'recorded';
  }
  // DRAFT / ORDERED / DELIVERING / PENDING: chưa ghi sổ -> luôn "Nháp" ở cột hiển thị,
  // nhãn vòng đời chi tiết nằm ở ReceiptStatusTag via lifecycleStatus.
  return 'draft';
}

export function resolveSavedDisplayStatus(receipt: {
  status: PersistedReceiptStatus | ReceiptStatus | string;
  lotCode?: string | null;
  confirmedBy?: string | null;
  materials?: Array<{
    lotCode?: string;
    quantity?: number;
    countedQuantity?: number;
    qualityResult?: string;
  }>;
}): ReceiptStatus {
  if (receipt.status === 'draft' || receipt.status === 'cancelled') return receipt.status;
  // status lưu kho là 'recorded' (legacy): đủ lô + đếm đủ + QC đạt => 'Hoàn thành'.
  // Dòng API chuyển qua SavedReceipt không có countedQuantity/QC thì chỉ cần
  // đủ lô + người xác nhận là coi như hoàn thành (đồng nhất với bảng kê).
  const materials = receipt.materials ?? [];
  if (materials.length === 0) {
    return receipt.confirmedBy ? 'completed' : 'recorded';
  }
  const receiptLot = (receipt.lotCode ?? '').trim();
  const allDone = materials.every((m) => {
    const hasLot = Boolean((m.lotCode ?? '').trim() || receiptLot);
    if (!hasLot) return false;
    // Thiếu thông tin kiểm đếm/QC (dòng API): chỉ cần có lô là đủ.
    if (m.countedQuantity === undefined && m.qualityResult === undefined) return true;
    const countedOk =
      typeof m.quantity === 'number' &&
      typeof m.countedQuantity === 'number' &&
      m.countedQuantity === m.quantity;
    return countedOk && m.qualityResult === 'passed';
  });
  if (allDone && Boolean(receipt.confirmedBy)) return 'completed';
  return 'recorded';
}

export interface GoodsReceipt {
  id: string;
  documentNumber: string;
  documentDate: string;
  documentDateIso: string;
  inboundParty: string;
  materialCode: string;
  materialName: string;
  lotCode?: string;
  materialGroup: string;
  quantity: number;
  unit: string;
  warehouseCode: string;
  receiptType: string;
  confirmedBy: string | null;
  status: ReceiptStatus;
  receiptId?: string;
  /** BE createdBy (account id). Local/mock rows may omit it (treated as own browser data). */
  createdById?: string;
  /**
   * Trạng thái vòng đời thô từ BE: DRAFT | ORDERED | DELIVERING | CONFIRMED | CANCELLED.
   * Dùng để hiển thị nhãn trạng thái đúng quy trình NCC nhận đơn -> giao hàng ->
   * nhập kho thành công. Thiếu trường này thì lùi về nhãn cũ (recorded/completed).
   */
  lifecycleStatus?: string;
  /**
   * Trạng thái thô của PHIẾU THU HỒI (`material_returns.status`).
   *
   * Có mặt -> dòng này là PHIẾU THU HỒI (vật tư về kho THUHOI từ công trình),
   * KHÔNG phải phiếu nhập kho. Cột TRẠNG THÁI hiển thị "Thu hồi" /
   * "Hoàn thành" / "Đã hủy" (BA 2026-11-29 lần 2).
   */
  recoveryStatus?: string;
  /**
   * Thời điểm TẠO phiếu (ISO-8601) — dùng làm KHÓA ưu tiên khi sắp xếp
   * "mới nhất lên đầu" (BA 2026-11-29 lần 3).
   *
   * Vì sao cần: `documentDateIso` chỉ là NGÀY nghiệp vụ (nhiều phiếu cùng
   * ngày) và SỐ PHIẾU không theo thứ tự tạo (TH6789 tạo sau TH12345 nhưng
   * 6789 < 12345). Không có mốc tạo thì không xác định được phiếu nào mới hơn.
   */
  createdAt?: string;
}
