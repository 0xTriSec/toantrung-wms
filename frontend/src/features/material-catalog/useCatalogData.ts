import { useCallback, useEffect, useState } from 'react';
import {
  describeCatalogError,
  fetchMaterials,
  fetchProjectSites,
  fetchSuppliers,
  fetchWarehouses,
  type MaterialApi,
  type ProjectSiteApi,
  type SupplierApi,
  type WarehouseApi,
} from './catalogApi';

/**
 * Nguồn dữ liệu danh mục duy nhất của FE (Giai đoạn 2, P0.2).
 *
 * Trước Giai đoạn 2: hook này đọc `localStorage` qua `materialStorage.ts`,
 * nên sửa danh mục trên UI không đồng bộ về DB — tồn kho và danh mục lệch nhau.
 * Nay mọi thao tác đọc đều gọi API BE.
 */

export interface CatalogData {
  materials: MaterialApi[];
  suppliers: SupplierApi[];
  projectSites: ProjectSiteApi[];
  warehouses: WarehouseApi[];
}

const EMPTY: CatalogData = {
  materials: [],
  suppliers: [],
  projectSites: [],
  warehouses: [],
};

export function useCatalogData() {
  const [data, setData] = useState<CatalogData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [materials, suppliers, projectSites, warehouses] = await Promise.all([
        fetchMaterials(),
        fetchSuppliers(),
        fetchProjectSites(),
        fetchWarehouses(),
      ]);
      setData({ materials, suppliers, projectSites, warehouses });
      setError('');
    } catch (cause) {
      setError(describeCatalogError(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...data, loading, error, reload };
}
