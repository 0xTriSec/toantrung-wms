export interface CatalogEntity {
  code: string;
  name: string;
  isActive: boolean;
  note?: string;
  phone?: string;
  email?: string;
  address?: string;
}
export type EntityKind = 'suppliers' | 'warehouses' | 'units';
export interface CatalogLot {
  id: string;
  lotCode: string;
  warehouse: string;
  supplierCode?: string;
  date: string;
  quantity?: number;
  documentNumber?: string;
  status?: 'recorded' | 'cancelled';
  note?: string;
}
export interface Material {
  code: string;
  name: string;
  unit: string;
  category: string;
  isActive: boolean;
  note?: string;
  warehouseCode?: string;
  supplierCode?: string;
  spctCode?: string;
  contractCode?: string;
  condition?: string;
  lots?: CatalogLot[];
}
export interface MaterialInput extends Material { initialLotCode?: string }
export interface MaterialLotRow extends CatalogLot { materialCode: string; materialName: string; source: string }
