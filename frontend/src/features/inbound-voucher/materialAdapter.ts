
export interface MaterialOption {
  code: string;
  name: string;
  unit: string;
  category: string;
  isActive: boolean;
  note?: string;
}

const STORAGE_KEY = 'wms_material_catalog_v1';

const defaultMaterials: MaterialOption[] = [
  {
    code: 'BG 17.02.2026',
    name: 'Keo dán màng BG 17.02.2026',
    unit: 'Gói',
    category: 'Vật tư',
    isActive: true,
  },
  {
    code: 'MH LCD 4.3INCH',
    name: 'Màn hình LCD 4.3inch HDMI',
    unit: 'Cái',
    category: 'Vật tư',
    isActive: true,
  },
  {
    code: 'USB3.0',
    name: 'USB 3.0 LAN UG',
    unit: 'Cái',
    category: 'Vật tư',
    isActive: true,
  },
];

export function getMaterials(): MaterialOption[] {
  const raw = localStorage.getItem(STORAGE_KEY);

  if (!raw) {
    return defaultMaterials;
  }

  const parsed: unknown = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error('Dữ liệu danh mục không hợp lệ.');
  }

  return parsed as MaterialOption[];
}
