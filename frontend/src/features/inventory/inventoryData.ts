export type WarehouseCode = 'KCTY' | 'KHOTP' | 'THUHOI';

export interface InventoryMaterial {
  code: string;
  name: string;
  category: string;
  unit: string;
  warehouse: WarehouseCode;
  opening: number;
  inbound: number | null;
  outbound: number | null;
  closing: number;
  counted: number | null;
  note?: string;
  projectCodes?: string[];
}

export interface FinishedGood {
  code: string;
  name: string;
  unit: string;
  warehouse: 'KHOTP';
  inbound: number;
  outbound: number;
  closing: number;
  counted: number | null;
}

export interface StockTransaction {
  date: string;
  voucher: string;
  materialCode: string;
  materialName?: string;
  unit?: string;
  type: 'in' | 'out';
  operationType: 'PURCHASE_RECEIPT' | 'PROJECT_ISSUE' | 'WARRANTY_ISSUE' | 'PROJECT_RETURN' | 'CANCELLATION_REVERSAL' | 'RECEIPT_CANCELLATION';
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  quantity: number;
  unitPrice: number;
  cost?: number;
  amount: number;
  warehouse: WarehouseCode;
  projectCode?: string;
  spctCode?: string;
  contractCode?: string;
  departmentCode?: string;
  lotCode?: string;
  description: string;
  partner?: string;
}

export const inventoryAsOf = '24/09/2026';

export const inventoryMaterials: InventoryMaterial[] = [
  { code: 'N_A35', name: 'Bộ xử lý Colorlight A35', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 5, outbound: 4, closing: 1, counted: 1 },
  { code: 'N_A500_1', name: 'Máy xử lý dữ liệu hình ảnh tự động Colorlight A500', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 0, closing: 1, counted: 1 },
  { code: 'N_KLS2C_5', name: 'Bộ xử lý KOMMANDER KLS2C_5', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 18, outbound: 17, closing: 1, counted: 1, note: 'Đang gửi bảo hành' },
  { code: 'N_KLS4U_2', name: 'Bộ xử lý KOMMANDER KLS4U đợt 2', category: 'Bộ xử lý', unit: 'Bộ', warehouse: 'KCTY', opening: 0, inbound: 1, outbound: 0, closing: 1, counted: 1 },
  { code: 'N_KP1_12', name: 'Bộ xử lý KP1_12', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 0, inbound: 12, outbound: 11, closing: 1, counted: 1 },
  { code: 'N_KP2H_4', name: 'Bộ xử lý KP2H_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 5, inbound: 0, outbound: 1, closing: 4, counted: 4 },
  { code: 'N_KP2HC_4', name: 'Bộ xử lý KP2HC_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 10, inbound: 0, outbound: 7, closing: 3, counted: 3 },
  { code: 'N_KP4H_4', name: 'Bộ xử lý KP4H_4', category: 'Bộ xử lý', unit: 'Cái', warehouse: 'KCTY', opening: 6, inbound: 0, outbound: 0, closing: 6, counted: 6 },
  { code: 'N_G616_4', name: 'Card G616_4', category: 'Card', unit: 'Cái', warehouse: 'KCTY', opening: 72, inbound: 0, outbound: 71, closing: 1, counted: 1 },
];

export const recoveredMaterials: InventoryMaterial[] = [
  { code: 'N_G612C_1', name: 'Card G612C_1', category: 'Card', unit: 'Cái', warehouse: 'THUHOI', opening: 8, inbound: null, outbound: null, closing: 8, counted: 53, note: 'Cần xác minh chênh lệch lớn trong file kiểm kho' },
  { code: 'R_RV908V32_2', name: 'Card RV908V32_2', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 28, inbound: null, outbound: null, closing: 26, counted: 29, note: 'V32: 19 cái; M32: 10 cái' },
  { code: 'R_RV908T32', name: 'Card RV908T32', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 4, inbound: null, outbound: null, closing: 4, counted: 4, note: 'Tồn cuối được suy ra từ tồn đầu và thực kiểm do ô nguồn để trống' },
  { code: 'R_RV908H32', name: 'Card RV908H32', category: 'Card thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 2, inbound: null, outbound: null, closing: 2, counted: 2, note: 'Tồn cuối được suy ra từ tồn đầu và thực kiểm do ô nguồn để trống' },
  { code: 'R_P10DIP_1', name: 'Module P10 bóng DIP out_1', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 43, inbound: null, outbound: null, closing: 15, counted: 15, note: 'Bể mặt nạ nhiều, sử dụng các bảng gắn mica, để bên trong trên cao' },
  { code: 'R_Q2.5PI_8', name: 'Module Q2.5Pro đợt 8', category: 'Module thu hồi', unit: 'Cái', warehouse: 'THUHOI', opening: 6, inbound: null, outbound: null, closing: 2, counted: 2 },
  { code: 'R_Q2.5PI_DEMO', name: 'Module Q2.5 H_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 7, inbound: null, outbound: null, closing: 3, counted: 3 },
  { code: 'R_Q2HI_DEMO', name: 'Module Q2H indoor_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 37, counted: 30, note: 'Thiếu 7 cái so với tồn sổ' },
  { code: 'R_Q4EI_DEMO', name: 'Module Q4E_DEMO', category: 'Hàng demo', unit: 'Cái', warehouse: 'THUHOI', opening: 62, inbound: null, outbound: null, closing: 10, counted: 10 },
];

export const finishedGoods: FinishedGood[] = [
  { code: '20712/2025/HĐCCTB', name: 'Bảng LED xe du lịch', unit: 'Bộ', warehouse: 'KHOTP', inbound: 1, outbound: 1, closing: 0, counted: null },
  { code: 'BG 17.02.2026', name: 'Gói kéo dây mạng', unit: 'Gói', warehouse: 'KHOTP', inbound: 1, outbound: 0, closing: 1, counted: null },
  { code: '03103/2026/HĐCCTB', name: 'Bảng điện tử P5', unit: 'Bộ', warehouse: 'KHOTP', inbound: 1, outbound: 0, closing: 1, counted: null },
];

export const finishedInventoryMaterials: InventoryMaterial[] = finishedGoods.map((item) => ({
  code: item.code,
  name: item.name,
  category: 'Thành phẩm',
  unit: item.unit,
  warehouse: item.warehouse,
  opening: 0,
  inbound: item.inbound,
  outbound: item.outbound,
  closing: item.closing,
  counted: item.counted,
  note: 'Chưa có số thực kiểm kho thành phẩm',
}));

export const stockTransactions: StockTransaction[] = [
  { date: '22/01/2026', voucher: 'MH2601037', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 1200000, cost: 0, amount: 1200000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 175 - 2026' },
  { date: '24/01/2026', voucher: 'PXK2601047', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 1200000, amount: 1200000, warehouse: 'KCTY', projectCode: '00601/2026/HĐCCTB', spctCode: '00601/2026/HĐCCTB', contractCode: '00601/2026/HĐCCTB', description: 'Xuất vật tư công trình', partner: 'B00926' },
  { date: '29/01/2026', voucher: 'MH2601054', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 2, unitPrice: 1200000, cost: 0, amount: 2400000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 195 - 2026' },
  { date: '29/01/2026', voucher: 'PXK2601057', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 2, unitPrice: 1200000, amount: 2400000, warehouse: 'KCTY', projectCode: '01301/2026/HĐCCTB', spctCode: '01301/2026/HĐCCTB', contractCode: '01301/2026/HĐCCTB', description: 'Xuất vật tư công trình', partner: 'B00930' },
  { date: '21/07/2026', voucher: 'MH2607058', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, cost: 0, amount: 2500000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 1428 - 2026' },
  { date: '08/08/2026', voucher: 'PXK2608017', materialCode: 'N_A35', type: 'out', operationType: 'PROJECT_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, amount: 2500000, warehouse: 'KCTY', projectCode: '209-26/HĐ/MS–SSU', spctCode: '209-26/HĐ/MS–SSU', contractCode: '209-26/HĐ/MS', description: 'Xuất vật tư công trình', partner: 'B01003' },
  { date: '15/09/2026', voucher: 'MH2609020', materialCode: 'N_A35', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 2500000, cost: 0, amount: 2500000, warehouse: 'KCTY', description: 'Nhập Bộ xử lý Colorlight A35', contractCode: 'HĐ 1324 - 2026' },
  { date: '29/08/2026', voucher: 'MH2609017', materialCode: 'N_A500_1', type: 'in', operationType: 'PURCHASE_RECEIPT', stockType: 'MATERIAL', quantity: 1, unitPrice: 14400000, cost: 0, amount: 14400000, warehouse: 'KCTY', description: 'Nhập máy xử lý Colorlight A500' },
  { date: '01/09/2026', voucher: 'PXK2609020', materialCode: 'N_KP2H_4', type: 'out', operationType: 'WARRANTY_ISSUE', stockType: 'MATERIAL', quantity: 1, unitPrice: 3600000, amount: 3600000, warehouse: 'KCTY', description: 'Xuất gửi bảo hành', partner: 'M00168' },
];

export function getVariance(item: Pick<InventoryMaterial, 'closing' | 'counted'>): number | null {
  return item.counted === null ? null : item.counted - item.closing;
}

export function getCalculatedClosing(item: Pick<InventoryMaterial, 'opening' | 'inbound' | 'outbound'>): number | null {
  if (item.inbound === null || item.outbound === null) return null;
  return item.opening + item.inbound - item.outbound;
}

export function getMaterial(code: string): InventoryMaterial | undefined {
  return getAllInventoryMaterials().find((item) => item.code === code);
}

export function getTransactions(materialCode: string): StockTransaction[] {
  return getAllStockTransactions().filter((transaction) => transaction.materialCode === materialCode);
}

export function getAllStockTransactions(): StockTransaction[] {
  if (typeof window === 'undefined') return stockTransactions;

  try {
    const raw = window.localStorage.getItem('toantrung_wms_stock_transactions_v1');
    if (!raw) return stockTransactions;
    const extra: unknown = JSON.parse(raw);
    return Array.isArray(extra) ? [...stockTransactions, ...extra as StockTransaction[]] : stockTransactions;
  } catch {
    return stockTransactions;
  }
}

export function getAllInventoryMaterials(): InventoryMaterial[] {
  const baseline = [...inventoryMaterials, ...finishedInventoryMaterials, ...recoveredMaterials]
    .map((item) => ({ ...item }));
  const byKey = new Map(baseline.map((item) => [`${item.warehouse}::${item.code}`, item]));

  for (const transaction of getAllStockTransactions().slice(stockTransactions.length)) {
    const key = `${transaction.warehouse}::${transaction.materialCode}`;
    let item = byKey.get(key);
    if (!item) {
      item = {
        code: transaction.materialCode,
        name: transaction.materialName ?? transaction.materialCode,
        category: transaction.stockType === 'RECOVERED' ? 'Vật tư thu hồi' : 'Vật tư',
        unit: transaction.unit ?? '—',
        warehouse: transaction.warehouse,
        opening: 0,
        inbound: 0,
        outbound: 0,
        closing: 0,
        counted: null,
        note: 'Phát sinh từ giao dịch mock của module xuất kho',
      };
      baseline.push(item);
      byKey.set(key, item);
    }

    if (transaction.type === 'in') {
      item.inbound = (item.inbound ?? 0) + transaction.quantity;
      item.closing += transaction.quantity;
    } else {
      item.outbound = (item.outbound ?? 0) + transaction.quantity;
      item.closing -= transaction.quantity;
    }
  }

  return baseline;
}

