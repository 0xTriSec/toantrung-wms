import { describe, expect, it } from 'vitest';
import type { SavedReceipt } from '../inbound-voucher/receiptForm.types';
import type { OutboundVoucher } from '../outbound-voucher/OutboundList';
import type { JournalMovement } from '../inventory/journalApi';
import { buildInboundApiEntries, buildJournalEntries, buildMovementEntries } from './journalData';

const receipt: SavedReceipt = {
  id: 'PN-1',
  documentNumber: 'PNK-001',
  documentDate: '2026-11-10',
  inboundParty: 'Nhà cung cấp A',
  warehouseCode: 'KCTY',
  receiptType: 'purchase',
  description: 'Nhập mua theo hợp đồng',
  materials: [
    { materialCode: 'VT-01', materialName: 'Vật tư 01', quantity: 2 },
    { materialCode: 'VT-02', materialName: 'Vật tư 02', quantity: 3 },
  ],
  status: 'recorded',
  lotCode: null,
  createdAt: '2026-11-10T08:00:00.000Z',
  confirmedBy: 'Kế toán kho',
};

const outbound: OutboundVoucher = {
  id: 'PX-1',
  code: 'PXK-001',
  date: '2026-11-11',
  warehouse: 'KCTY',
  type: 'PROJECT',
  receiver: 'Công trình A',
  status: 'COMPLETED',
  createdBy: 'Kế toán kho',
  items: [
    { materialCode: 'VT-01', materialName: 'Vật tư 01', lotCode: 'LO-01', quantity: 4, unit: 'Cái' },
    { materialCode: 'VT-02', materialName: 'Vật tư 02', lotCode: 'LO-02', quantity: 1, unit: 'Cái' },
  ],
};

describe('journalData', () => {
  it('tạo đúng một dòng nhật ký cho mỗi phiếu, không tách theo từng vật tư', () => {
    const entries = buildJournalEntries([receipt], [outbound]);

    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.documentNumber)).toEqual(['PXK-001', 'PNK-001']);
    expect(entries.find((entry) => entry.documentNumber === 'PNK-001')).toMatchObject({
      direction: 'IN',
      lineCount: 2,
      totalQuantity: 5,
      operationLabel: 'Nhập mua',
      status: 'RECORDED',
    });
    expect(entries.find((entry) => entry.documentNumber === 'PXK-001')).toMatchObject({
      direction: 'OUT',
      lineCount: 2,
      totalQuantity: 5,
      operationLabel: 'Xuất cho công trình',
      status: 'COMPLETED',
    });
  });

  it('gộp nhiều dòng sổ cái API của cùng chứng từ thành một dòng nhật ký', () => {
    const movement = (id: string, materialCode: string, quantity: string): JournalMovement => ({
      id,
      documentDate: '2026-11-12',
      sequence: id,
      documentNumber: 'PXK-API-001',
      operationType: 'PROJECT_ISSUE',
      direction: 'OUT',
      quantity,
      materialCode,
      materialName: materialCode,
      unit: 'Cái',
      lotCode: null,
      warehouseCode: 'KCTY',
      projectCode: 'CT-01',
      stockType: 'MATERIAL',
      partnerCode: 'DT-01',
      spctCode: null,
      description: 'Xuất công trình',
      status: 'COMPLETED',
      sourceType: 'OUTBOUND',
      sourceId: 'PX-API-1',
    });

    const entries = buildMovementEntries([
      movement('1', 'VT-01', '2'),
      movement('2', 'VT-02', '3'),
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      documentNumber: 'PXK-API-001',
      lineCount: 2,
      totalQuantity: 5,
      operationLabel: 'Xuất cho công trình',
    });
  });

  it('ưu tiên số phiếu nhập chính thức do API trả về', () => {
    const entries = buildInboundApiEntries([{
      id: 'inbound-api-id',
      receiptNumber: 'PNK-2026-001',
      warehouseId: 'KCTY',
      receivedDate: '2026-11-15',
      supplierId: 'NCC-01',
      lines: [{ materialId: 'VT-01', quantity: '2' }],
      status: 'CONFIRMED',
      version: 2,
      createdBy: 'warehouse-user',
      confirmedBy: 'warehouse-user',
    }]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      documentNumber: 'PNK-2026-001',
      status: 'RECORDED',
      totalQuantity: 2,
    });
  });
});
