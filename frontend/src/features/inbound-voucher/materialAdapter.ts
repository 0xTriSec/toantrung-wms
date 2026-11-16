import { fetchMaterials } from '../material-catalog/catalogApi';

export interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category: string;
  isActive: boolean;
  description?: string | null;
}

/**
 * Adapter vật tư cho màn Phiếu nhập (Giai đoạn 2, P0.2).
 *
 * Trước Giai đoạn 2: đọc `localStorage` qua `materialStorage.ts`, nên vật tư
 * do BE quản lý không xuất hiện trong danh sách chọn của phiếu nhập.
 * Nay đọc trực tiếp từ `GET /materials`.
 */
export async function fetchMaterialOptions(): Promise<MaterialOption[]> {
  const rows = await fetchMaterials();
  return rows.map((material) => ({
    code: material.code,
    name: material.name,
    unit: material.unit,
    category: material.category,
    isActive: material.isActive,
    description: material.description,
  }));
}
