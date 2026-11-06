import type { QualityResult } from './qualityInspection';

const STORAGE_KEY = 'wms_mock_goods_receipts';

export interface InspectionReceiptMaterial {
  materialCode?: string;
  materialName?: string;
  qualityResult?: QualityResult;
}

export interface InspectionReceipt {
  id: string;
  documentNumber: string;
  status: 'draft' | 'recorded' | 'cancelled';
  materials: InspectionReceiptMaterial[];
}

export function getInspectionReceipts(): InspectionReceipt[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some(receipt =>
    !receipt || typeof receipt.id !== 'string' ||
    !Array.isArray(receipt.materials) ||
    receipt.materials.some((line: unknown) => !line || typeof line !== 'object' || Array.isArray(line)),
  )) {
    throw new Error('Dữ liệu phiếu nhập không hợp lệ.');
  }
  return parsed as InspectionReceipt[];
}

export function saveInspectionResult(
  snapshot: InspectionReceipt,
  index: number,
  result: QualityResult,
): void {
  const receipts = getInspectionReceipts();
  const current = receipts.find(receipt => receipt.id === snapshot.id);
  if (current?.status !== 'draft' || !current.materials[index] ||
      JSON.stringify(current.materials) !== JSON.stringify(snapshot.materials)) {
    throw new Error('Phiếu đã thay đổi. Hãy tải lại trước khi lưu.');
  }

  const materials = current.materials.map((line, position) =>
    position === index ? { ...line, qualityResult: result } : line,
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(
    receipts.map(receipt => receipt.id === current.id ? { ...current, materials } : receipt),
  ));
}
