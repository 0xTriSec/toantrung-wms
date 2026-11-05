
import type { QualityResult } from './qualityInspection';

const STORAGE_KEY = 'wms_mock_goods_receipts';

export interface InspectionReceiptMaterial {
  materialCode?: string;
  materialName?: string;
  quantity?: number;
  countedQuantity?: number;
  qualityResult?: QualityResult;
  lotCode?: string;
}

export interface InspectionReceipt {
  id: string;
  documentNumber: string;
  status: 'draft' | 'recorded' | 'cancelled';
  materials: InspectionReceiptMaterial[];
  [key: string]: unknown;
}

export function getInspectionReceipts(): InspectionReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed)
      ? (parsed as InspectionReceipt[])
      : [];
  } catch {
    return [];
  }
}

export function updateInspectionReceipt(
  receipt: InspectionReceipt,
): boolean {
  const receipts = getInspectionReceipts();

  const receiptExists = receipts.some(
    (item) => item.id === receipt.id,
  );

  if (!receiptExists) {
    return false;
  }

  const updatedReceipts = receipts.map((item) =>
    item.id === receipt.id ? receipt : item,
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(updatedReceipts),
  );

  return true;
}
