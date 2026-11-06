
import type { GoodsReceipt } from './receipt.types';

export const mockReceipts: GoodsReceipt[] = [
  {
    id: '1',
    documentNumber: 'PNK2602012',
    documentDate: '06/02/2026',
    inboundParty: 'B00807 · Đối tượng giao',
    materialCode: 'BG 17.02.2026',
    materialName: 'Kéo dây mạng',
    materialGroup: 'network',
    quantity: 1,
    unit: 'Gói',
    warehouseCode: 'KHOTP',
    receiptType: 'Nhập thành phẩm',
    confirmedBy: 'Kế toán kho',
    status: 'recorded',
  },
  {
    id: '2',
    documentNumber: 'MH2604014',
    documentDate: '07/04/2026',
    inboundParty: 'M00325 · Nhà cung cấp',
    materialCode: 'MH LCD 4.3INCH',
    materialName: 'Màn hình LCD 4.3inch HDMI',
    materialGroup: 'equipment',
    quantity: 8,
    unit: 'Bộ',
    warehouseCode: 'KCTY',
    receiptType: 'Mua hàng',
    confirmedBy: 'Kế toán kho',
    status: 'recorded',
  },
  {
    id: '3',
    documentNumber: 'MH2610205',
    documentDate: '12/10/2026',
    inboundParty: 'M00200 · Nhà cung cấp',
    materialCode: 'USB3.0',
    materialName: 'USB 3.0 LAN UG',
    materialGroup: 'network',
    quantity: 1,
    unit: 'Cái',
    warehouseCode: 'KCTY',
    receiptType: 'Mua hàng',
    confirmedBy: null,
    status: 'draft',
  },
  {
    id: '4',
    documentNumber: 'PNK260337',
    documentDate: '27/03/2026',
    inboundParty: 'A00001 · Đối tượng giao',
    materialCode: '03103/2026/HĐCCTB',
    materialName: 'Bảng điện tử P5',
    materialGroup: 'electrical',
    quantity: 1,
    unit: 'Bộ',
    warehouseCode: 'KHOTP',
    receiptType: 'Nhập thành phẩm',
    confirmedBy: 'Kế toán kho',
    status: 'cancelled',
  },
];

export function getMockReceipt(id: string): import('./receiptForm.types').SavedReceipt | undefined {
  const row = mockReceipts.find(item => item.id === id);
  if (!row) return undefined;
  const [day, month, year] = row.documentDate.split('/');
  return {
    id: row.id, documentNumber: row.documentNumber, documentDate: `${year}-${month}-${day}`,
    inboundParty: row.inboundParty, warehouseCode: row.warehouseCode,
    receiptType: row.receiptType === 'Mua hàng' ? 'purchase' : 'production',
    description: '', status: row.status, lotCode: null, createdAt: `${year}-${month}-${day}T00:00:00.000Z`,
    confirmedBy: row.confirmedBy ?? undefined,
    materials: [{materialCode: row.materialCode, materialName: row.materialName, unit: row.unit,
      quantity: row.quantity, materialGroup: row.materialGroup,
      unitPrice: row.receiptType === 'Mua hàng' ? 10000 : undefined,
      countedQuantity: row.status === 'recorded' ? row.quantity : undefined,
      qualityResult: row.status === 'recorded' ? 'passed' : 'pending'}],
  };
}
