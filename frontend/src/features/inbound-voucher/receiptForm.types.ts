
export type ReceiptQualityResult =
  | 'passed'
  | 'failed'
  | 'pending';

export interface ReceiptMaterialFormValue {
  materialCode?: string;
  materialGroup?: string;
  materialName?: string;
  unit?: string;
  quantity?: number;
  countedQuantity?: number;
  qualityResult?: ReceiptQualityResult;
  condition?: string;
  note?: string;
  unitPrice?: number;
  projectCode?: string;
  contractCode?: string;
  sourceDocumentCode?: string;
  counterAccount?: string;
  cost?: number;
  sourceAmount?: number;
  foreignUnitPrice?: number;
  foreignAmount?: number;
  groupName?: string;
  lineDescription?: string;
  supplierLotCode?: string;
  lotCode?: string;
  /**
   * H1 (BA 2026-12-06): loại số lượng của vật tư — 'INTEGER' | 'DECIMAL'.
   * UI dùng để đặt precision/step cho ô nhập số lượng (0 chữ số lẻ vs 3).
   */
  quantityType?: 'INTEGER' | 'DECIMAL';
}

export interface ReceiptFormValues {
  documentNumber?: string;
  documentDate?: import('dayjs').Dayjs;
  inboundParty?: string;
  warehouseCode?: string;
  receiptType?: string;
  description?: string;
  condition?: string;
  conditionNote?: string;
  /**
   * Mã công trình (Mã SPCT) dùng cho phiếu thu hồi kho thu hồi (BA 2026-11-29).
   * Khi kho nhập = THUHOI, ô "Mã KH / Đối tượng nhập" bị ẩn và dùng ô này.
   */
  recoveryProjectCode?: string;
  materials?: ReceiptMaterialFormValue[];
}

export interface SavedReceipt {
  confirmedBy?: string;
  confirmedAt?: string;
  confirmedByName?: string;
  createdById?: string;
  createdByName?: string;
  appliedReturnIds?: string[];
  id: string;
  documentNumber: string;
  documentDate: string;
  inboundParty: string;
  warehouseCode: string;
  receiptType: string;
  description: string;
  condition?: string;
  conditionNote?: string;
  materials: ReceiptMaterialFormValue[];
  status: 'draft' | 'recorded' | 'cancelled';
  /**
   * Trạng thái thô của PHIẾU THU HỒI (`material_returns.status`).
   *
   * Có mặt -> đây là phiếu thu hồi (KHÔNG phải phiếu nhập kho) -> modal chi
   * tiết hiện nhãn "Thu hồi" / "Hoàn thành" / "Đã hủy" đồng bộ với bảng kê,
   * Nhật Ký Nhập – Xuất và Nhật ký hoạt động (BA 2026-11-29 lần 3).
   */
  recoveryStatus?: string;
  unitPrice?: number;
  lotCode: string | null;
  createdAt: string;
  cancelReason?: string;
  cancelledAt?: string;
}
