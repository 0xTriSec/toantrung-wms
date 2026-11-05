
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
  confirmedBy?: string;
  confirmedAt?: string;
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
