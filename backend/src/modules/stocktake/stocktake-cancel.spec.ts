import 'reflect-metadata';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

// RED G4: xóa mềm đợt kiểm kê kèm lý do + audit, không đổi tồn kho.
const manager = {
  id: 'kho-1',
  permissions: ['stocktake:manage'],
  mustChangePassword: false,
} as AuthUser;
const approver = {
  id: 'ktt-1',
  permissions: ['stocktake:manage', 'stocktake:approve'],
  mustChangePassword: false,
} as unknown as AuthUser;

function fixture(status = 'IN_PROGRESS') {
  const record: any = {
    id: 'st-cancel-1',
    stockTakeNumber: 'KK-KCTY-20261121-QA01',
    warehouseId: 'wh-1',
    warehouse: { warehouseCode: 'KCTY', warehouseName: 'Kho KCTY' },
    stockTakePeriod: '2026-11',
    stockTakeDate: new Date('2026-11-21'),
    stockTakerId: manager.id,
    stockTaker: { fullName: 'Ke toan kho', username: 'ketoankho01' },
    status,
    note: null,
    approvedById: null,
    approvedAt: null,
    approvedBy: null,
    details: [],
  };
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    stockTakeNote: {
      findUnique: jest.fn().mockResolvedValue(record),
      update: jest.fn().mockImplementation(async ({ data }: any) => Object.assign({}, record, data)),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([record]),
    },
    stockTakeDetail: { update: jest.fn() },
    inventory: { update: jest.fn(), upsert: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    inventoryTransaction: { create: jest.fn(), createMany: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    stockTakeNote: tx.stockTakeNote,
    $transaction: jest.fn(async (work: any) => work(tx)),
  };
  const inventory = { getBalance: jest.fn().mockResolvedValue('0'), postInbound: jest.fn(), postOutbound: jest.fn(), postReturn: jest.fn() };
  const catalog = {
    validateWarehouse: jest.fn().mockResolvedValue('wh-1'),
    validateLine: jest.fn().mockResolvedValue({ materialCode: 'A', batchId: null }),
  };
  const service = new StocktakeService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    { catalog } as any,
  );
  return { record, tx, prisma, service };
}

describe('G4 stocktake cancel (additive, soft-delete)', () => {
  it('IN_PROGRESS do nguoi co manage xoa duoc, ghi audit, khong doi ton', async () => {
    const f = fixture('IN_PROGRESS');
    const res: any = await f.service.cancel(manager, f.record.id, { reason: 'Nhap nham kho' } as any);
    expect(res.status).toBe('CANCELLED');
    expect(f.tx.stockTakeNote.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: f.record.id }, data: expect.objectContaining({ status: 'CANCELLED' }) }),
    );
    expect(f.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'STOCKTAKE_CANCEL', entity: 'stocktake' }) }),
    );
    for (const m of Object.values(f.tx.inventory) as any[]) expect(m).not.toHaveBeenCalled();
    for (const m of Object.values(f.tx.inventoryTransaction) as any[]) expect(m).not.toHaveBeenCalled();
  });
  it('PENDING_APPROVAL chi nguoi co approve xoa duoc', async () => {
    const f = fixture('PENDING_APPROVAL');
    await expect(f.service.cancel(manager, f.record.id, { reason: 'Nhap nham kho' } as any)).rejects.toMatchObject({ status: 403 });
    const g = fixture('PENDING_APPROVAL');
    const res: any = await g.service.cancel(approver, g.record.id, { reason: 'Nhap nham kho' } as any);
    expect(res.status).toBe('CANCELLED');
  });
  it('APPROVED khong cho xoa + ly do bat buoc', async () => {
    const f = fixture('APPROVED');
    await expect(f.service.cancel(approver, f.record.id, { reason: 'Nhap nham kho' } as any)).rejects.toMatchObject({ status: 409 });
    const g = fixture('IN_PROGRESS');
    await expect(g.service.cancel(approver, g.record.id, { reason: 'ab' } as any)).rejects.toMatchObject({ status: 400 });
  });
  it('xoa 2 lan idempotent, khong ghi audit trung', async () => {
    const f = fixture('CANCELLED');
    const res: any = await f.service.cancel(approver, f.record.id, { reason: 'Nhap nham kho' } as any);
    expect(res.status).toBe('CANCELLED');
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });
});
