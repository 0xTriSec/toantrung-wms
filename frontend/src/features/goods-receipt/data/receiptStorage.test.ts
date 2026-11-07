import { beforeEach, describe, expect, it } from 'vitest';
import type { SavedReceipt } from '../types/receiptForm.types';
import { getSavedReceipts, saveCount } from './receiptStorage';

const receipt = (qualityResult: 'passed' | 'failed' | 'pending' = 'passed'): SavedReceipt => ({
  id: 'receipt-1',
  documentNumber: 'PNK-001',
  documentDate: '2026-11-07',
  inboundParty: 'M00325',
  warehouseCode: 'KCTY',
  receiptType: 'purchase',
  description: '',
  materials: [{
    materialCode: 'N_A35',
    materialName: 'Bộ xử lý Colorlight A35',
    unit: 'Bộ',
    quantity: 5,
    qualityResult,
  }],
  status: 'draft',
  lotCode: null,
  createdAt: '2026-11-07T00:00:00.000Z',
});

describe('Tiếp nhận và kiểm đếm', () => {
  beforeEach(() => localStorage.clear());

  it('lưu số thực nhận cho dòng đã đạt kiểm tra chất lượng', () => {
    const snapshot = receipt();
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([snapshot]));

    saveCount(snapshot, 0, 4);

    expect(getSavedReceipts()[0].materials[0].countedQuantity).toBe(4);
  });

  it('chặn số âm và dòng chưa đạt chất lượng', () => {
    const snapshot = receipt('pending');
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([snapshot]));

    expect(() => saveCount(snapshot, 0, -1)).toThrow();
    expect(() => saveCount(snapshot, 0, 5)).toThrow(/chất lượng/i);
  });

  it('chặn ghi đè khi phiếu đã thay đổi', () => {
    const snapshot = receipt();
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([{
      ...snapshot,
      materials: [{ ...snapshot.materials[0], quantity: 6 }],
    }]));

    expect(() => saveCount(snapshot, 0, 5)).toThrow(/thay đổi/i);
  });
});
