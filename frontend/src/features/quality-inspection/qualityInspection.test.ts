import { beforeEach, describe, expect, it } from 'vitest';
import {
  hasFailedQuality,
  hasPendingQuality,
  isMaterialInspectionCompleted,
} from './qualityInspection';
import { getInspectionReceipts, saveInspectionResult } from './qualityReceiptAdapter';

describe('Kiểm tra chất lượng', () => {
  beforeEach(() => localStorage.clear());

  it('phân biệt trạng thái chờ, không đạt và hoàn tất', () => {
    expect(hasPendingQuality([{ qualityResult: 'pending' }])).toBe(true);
    expect(hasFailedQuality([{ qualityResult: 'failed' }])).toBe(true);
    expect(isMaterialInspectionCompleted({
      quantity: 5,
      countedQuantity: 5,
      qualityResult: 'passed',
    })).toBe(true);
    expect(isMaterialInspectionCompleted({
      quantity: 5,
      countedQuantity: 4,
      qualityResult: 'passed',
    })).toBe(false);
  });

  it('lưu kết quả kiểm định cho phiếu nháp', () => {
    const snapshot = {
      id: 'receipt-1',
      documentNumber: 'PNK-001',
      status: 'draft' as const,
      materials: [{ materialCode: 'N_A35', materialName: 'Bộ xử lý A35', qualityResult: 'pending' as const }],
    };
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([snapshot]));

    saveInspectionResult(snapshot, 0, 'passed');

    expect(getInspectionReceipts()[0].materials[0].qualityResult).toBe('passed');
  });

  it('chặn cập nhật phiếu đã ghi nhận', () => {
    const snapshot = {
      id: 'receipt-1',
      documentNumber: 'PNK-001',
      status: 'recorded' as const,
      materials: [{ qualityResult: 'pending' as const }],
    };
    localStorage.setItem('wms_mock_goods_receipts', JSON.stringify([snapshot]));

    expect(() => saveInspectionResult(snapshot, 0, 'passed')).toThrow(/thay đổi/i);
  });
});
