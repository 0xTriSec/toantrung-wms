
export type QualityResult = 'pending' | 'passed' | 'failed';

export interface InspectionMaterial {
  quantity?: number;
  countedQuantity?: number;
  qualityResult?: QualityResult;
}

export const QUALITY_OPTIONS: {
  value: QualityResult;
  label: string;
}[] = [
  { value: 'pending', label: 'Chưa kiểm tra' },
  { value: 'passed', label: 'Đạt' },
  { value: 'failed', label: 'Không đạt' },
];

export function hasPendingQuality(
  materials: InspectionMaterial[],
): boolean {
  return materials.some(
    (material) =>
      !material.qualityResult ||
      material.qualityResult === 'pending',
  );
}

export function hasFailedQuality(
  materials: InspectionMaterial[],
): boolean {
  return materials.some(
    (material) => material.qualityResult === 'failed',
  );
}

export function isMaterialInspectionCompleted(
  material: InspectionMaterial,
): boolean {
  return (
    typeof material.quantity === 'number' &&
    typeof material.countedQuantity === 'number' &&
    material.countedQuantity === material.quantity &&
    material.qualityResult === 'passed'
  );
}
