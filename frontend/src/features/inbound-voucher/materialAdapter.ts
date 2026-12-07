import { fetchMaterials } from '../material-catalog/catalogApi';

export interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category: string;
  isActive: boolean;
  description?: string | null;
  /**
   * H1 (BA 2026-12-06): loại số lượng — 'INTEGER' (mặc định) | 'DECIMAL'.
   * FE dùng để đặt precision/step cho ô nhập số lượng.
   */
  quantityType?: 'INTEGER' | 'DECIMAL';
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
    quantityType: material.quantityType,
  }));
}
