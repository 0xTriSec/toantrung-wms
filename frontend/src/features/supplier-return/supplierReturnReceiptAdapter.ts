
const STORAGE_KEY = 'wms_mock_goods_receipts';

export interface SupplierReceiptMaterial {
  materialCode?: string;
  materialName?: string;
  unit?: string;
  quantity?: number;
  countedQuantity?: number;
  qualityResult?: 'pending' | 'passed' | 'failed';
  lotCode?: string;
  [key: string]: unknown;
}

export interface SupplierReceipt {
  id: string;
  documentNumber: string;
  inboundParty: string;
  status: 'draft' | 'recorded' | 'cancelled';
  materials: SupplierReceiptMaterial[];
  appliedReturnIds?: string[];
  [key: string]: unknown;
}

export function getSavedReceipts(): SupplierReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed)
      ? (parsed as SupplierReceipt[])
      : [];
  } catch {
    return [];
  }
}

export function updateReceipt(
  receipt: SupplierReceipt,
): boolean {
  const receipts = getSavedReceipts();

  const exists = receipts.some(
    (item) => item.id === receipt.id,
  );

  if (!exists) return false;

  const updatedReceipts = receipts.map((item) =>
    item.id === receipt.id ? receipt : item,
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(updatedReceipts),
  );

  return true;
}
