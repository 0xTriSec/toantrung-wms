
import { getMaterials as getCatalogMaterials } from '../material-catalog/materialStorage';

export interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category: string;
  isActive: boolean;
  note?: string;
}

export function getMaterials(): MaterialOption[] {
  return getCatalogMaterials().map((material) => ({
    code: material.code,
    name: material.name,
    unit: material.unit,
    category: material.category,
    isActive: material.isActive,
    note: material.note,
  }));
}
