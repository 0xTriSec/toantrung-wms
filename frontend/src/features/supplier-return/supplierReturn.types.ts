
export type SupplierReturnReason =
  | 'quality_failed'
  | 'quantity_shortage'
  | 'other';

export type SupplierReturnStatus =
  | 'waiting_redelivery'
  | 'partially_redelivered'
  | 'completed';

export type RedeliveryQualityResult =
  | 'passed'
  | 'failed';

export interface SupplierReturnMaterial {
  materialCode: string;
  materialName: string;
  unit: string;

  // Số lượng dự kiến theo chứng từ giao hàng
  expectedQuantity: number;

  // Số lượng thực tế kiểm đếm
  countedQuantity?: number;

  // Số lượng NCC phải giao lại
  returnQuantity: number;
}

export interface SupplierRedelivery {
  id: string;
  deliveredAt: string;

  // Số lượng thực tế nhận trong lần giao lại
  quantity: number;

  qualityResult: RedeliveryQualityResult;
  note: string;
}

export interface SupplierReturn {
  id: string;
  returnCode: string;

  // Liên kết với phiếu tiếp nhận/nhập kho
  receiptId: string;
  documentNumber: string;

  supplierName: string;

  material: SupplierReturnMaterial;

  reason: SupplierReturnReason;
  reasonNote: string;

  status: SupplierReturnStatus;

  redeliveries: SupplierRedelivery[];

  createdAt: string;
  updatedAt: string;
}

export interface CreateSupplierReturnInput {
  receiptId: string;
  documentNumber: string;
  supplierName: string;

  material: SupplierReturnMaterial;

  reason: SupplierReturnReason;
  reasonNote: string;
}

export interface CreateRedeliveryInput {
  quantity: number;
  qualityResult: RedeliveryQualityResult;
  note: string;
}
