import { beforeEach, describe, expect, it } from 'vitest';
import { readMockStockTransactions } from '../../services/mockStockLedger';
import type { SavedReceipt } from './receiptForm.types';
import { recordInboundCancellation, recordInboundStock, syncInboundStockAfterEdit } from './inboundStockLedger';

const receipt: SavedReceipt = {
  id: 'receipt-1',
  documentNumber: 'MH2611001',
  documentDate: '2026-11-07',
  inboundParty: 'M00325 · Công ty Thiết bị Hiển thị',
  warehouseCode: 'KCTY',
  receiptType: 'purchase',
  description: 'Nhập mua thử nghiệm',
  materials: [{
    materialCode: 'N_A35',
    materialName: 'Bộ xử lý Colorlight A35',
    unit: 'Bộ',
    quantity: 2,
    countedQuantity: 2,
    unitPrice: 1_200_000,
    lotCode: 'LO-261107-01',
  }],
  status: 'recorded',
  lotCode: 'LO-261107-01',
  createdAt: '2026-11-07T00:00:00.000Z',
};

describe('Liên kết phiếu nhập với sổ kho mock', () => {
  beforeEach(() => localStorage.clear());

  it('ghi tăng tồn đúng một lần khi xác nhận phiếu', () => {
    recordInboundStock(receipt);
    recordInboundStock(receipt);
    expect(readMockStockTransactions()).toHaveLength(1);
    expect(readMockStockTransactions()[0]).toMatchObject({
      voucher: 'MH2611001',
      type: 'in',
      quantity: 2,
      lotCode: 'LO-261107-01',
    });
  });

  it('ghi giao dịch đảo tồn khi hủy phiếu đã cập nhật sổ kho', () => {
    recordInboundStock(receipt);
    recordInboundCancellation(receipt);
    expect(readMockStockTransactions()).toHaveLength(2);
    expect(readMockStockTransactions()[1]).toMatchObject({
      type: 'out',
      operationType: 'RECEIPT_CANCELLATION',
      quantity: 2,
    });
  });

  it('đồng bộ lại thông tin chứng từ khi sửa phiếu đã ghi nhận', () => {
    recordInboundStock(receipt);
    syncInboundStockAfterEdit(receipt, {
      ...receipt,
      documentNumber: 'MH2611002',
      warehouseCode: 'KHOTP',
    });
    expect(readMockStockTransactions()).toHaveLength(1);
    expect(readMockStockTransactions()[0]).toMatchObject({
      voucher: 'MH2611002',
      warehouse: 'KHOTP',
    });
  });
});
