export type ReceiptQualityResult = 'passed' | 'failed' | 'pending';

export interface ReceiptMaterialFormValue {
  materialCode?: string;
  materialName?: string;
  unit?: string;
  /** Số lượng trên phiếu giao hàng (giữ tên cũ để tương thích Excel). */
  quantity?: number;
  /** Số lượng Kế toán kho thực tế kiểm đếm. */
  countedQuantity?: number;
  /** Kết quả kiểm tra chất lượng được thông báo. */
  qualityResult?: ReceiptQualityResult;
  condition?: string;
  note?: string;
  unitPrice?: number;
  /** Mã lô nguồn từ Excel/NCC, khác mã lô WMS sinh khi xác nhận. */
  supplierLotCode?: string;
  lotCode?: string;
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
  materials?: ReceiptMaterialFormValue[];
}

export interface SavedReceipt {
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
  unitPrice?: number;
  lotCode: string | null;
  createdAt: string;
  cancelReason?: string;
  cancelledAt?: string;
}
