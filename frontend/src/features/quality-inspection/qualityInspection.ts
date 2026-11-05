
import type { ReceiptMaterialFormValue } from '../goods-receipt/types/receiptForm.types';

export type QualityResult = 'pending' | 'passed' | 'failed';

export const QUALITY_OPTIONS: {
  value: QualityResult;
  label: string;
}[] = [
  { value: 'pending', label: 'Chưa kiểm tra' },
  { value: 'passed', label: 'Đạt' },
  { value: 'failed', label: 'Không đạt' },
];

export function hasPendingQuality(
  materials: ReceiptMaterialFormValue[],
): boolean {
  return materials.some(
    (material) =>
      !material.qualityResult ||
      material.qualityResult === 'pending',
  );
}

export function hasFailedQuality(
  materials: ReceiptMaterialFormValue[],
): boolean {
  return materials.some(
    (material) => material.qualityResult === 'failed',
  );
}

export function isMaterialInspectionCompleted(
  material: ReceiptMaterialFormValue,
): boolean {
  return (
    typeof material.quantity === 'number' &&
    typeof material.countedQuantity === 'number' &&
    material.countedQuantity === material.quantity &&
    material.qualityResult === 'passed'
  );
}
