import { describe, expect, it } from 'vitest';
import { buildCancellationTransactions, buildReturnTransaction, isOverAvailable, isPositiveQuantity } from './outboundDomain';

describe('outbound domain rules', () => {
  it('accepts positive decimal quantities', () => {
    expect(isPositiveQuantity(0.5)).toBe(true);
    expect(isPositiveQuantity(1.25)).toBe(true);
    expect(isPositiveQuantity(0)).toBe(false);
  });

  it('marks an overstock quantity as a warning condition', () => {
    expect(isOverAvailable(10.5, 10)).toBe(true);
    expect(isOverAvailable(10, 10)).toBe(false);
  });

  it('creates an inbound stock transaction for returned goods', () => {
    const transaction = buildReturnTransaction({
      id: 'return-1',
      returnCode: 'TH-2026-001',
      voucherId: 'voucher-1',
      voucherCode: 'PX-2026-001',
      projectCode: 'CT-001',
      materialCode: 'LED-P3',
      materialName: 'Module LED P3',
      lotCode: 'LO-001',
      unit: 'Tấm',
      quantity: 0.5,
      condition: 'GOOD',
      receivingWarehouse: 'THUHOI',
      returnDate: '2026-11-05',
      reason: 'Vật tư còn dư',
      receiver: 'Thủ kho',
      createdAt: '2026-11-05T10:00:00.000Z',
    });

    expect(transaction).toMatchObject({
      type: 'in',
      operationType: 'PROJECT_RETURN',
      stockType: 'RECOVERED',
      warehouse: 'THUHOI',
      quantity: 0.5,
      voucher: 'TH-2026-001',
    });
  });

  it('reverses completed outbound stock when a voucher is cancelled', () => {
    const [transaction] = buildCancellationTransactions({
      id: 'voucher-1', code: 'PX-2026-001', date: '2026-11-05', warehouse: 'KCTY',
      type: 'PROJECT', receiver: 'Công trình', projectCode: 'CT-001', status: 'COMPLETED',
      createdBy: 'Kế toán', items: [{ materialCode: 'LED-P3', materialName: 'Module LED P3', lotCode: 'LO-001', quantity: 2.5, unit: 'Tấm' }],
    });

    expect(transaction).toMatchObject({
      voucher: 'HUY-PX-2026-001',
      type: 'in',
      operationType: 'CANCELLATION_REVERSAL',
      quantity: 2.5,
    });
  });
});
