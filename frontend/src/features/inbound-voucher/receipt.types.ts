
export type ReceiptStatus =
  | 'recorded'
  | 'draft'
  | 'cancelled';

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
}
