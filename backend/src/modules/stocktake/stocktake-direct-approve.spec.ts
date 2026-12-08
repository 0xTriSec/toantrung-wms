import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

/**
 * BA 2026-12-06 (V2.9 - fix "duyệt phải qua 2 bước"):
 *
 * Trước đây để duyệt được đợt kiểm kê phải:
 *   bước 1: bấm "Gửi duyệt"   (POST /stocktakes/:id/submit)
 *   bước 2: bấm "Duyệt chênh lệch" (POST /stocktakes/:id/approve)
 * Bắt buộc 2 lần bấm ở 2 màn khác nhau -> vô lý nghiệp vụ, dễ hiểu nhầm.
 *
 * Quyết định mới: người có `stocktake:approve` được duyệt THẲNG đợt đang
 * IN_PROGRESS. Backend tự chuyển IN_PROGRESS -> PENDING_APPROVAL -> APPROVED
 * trong CÙNG một transaction, vẫn ghi đủ 2 dòng audit (STOCKTAKE_SUBMIT +
 * STOCKTAKE_APPROVE) để không mất vết kiểm toán, và vẫn giữ ràng buộc
 * nghiệp vụ: đếm đủ 100% dòng + mọi dòng lệch có lý do giải trình.
 */

const warehouseId = '30000000-0000-4000-8000-000000000001';
const detailDown = '30000000-0000-4000-8000-000000000002';

const approver = {
  id: 'account-approver',
  permissions: ['stocktake:manage', 'stocktake:approve'],
  mustChangePassword: false,
} as AuthUser;

function fixture(options: { status?: string; counted?: boolean } = {}) {
  const status = options.status ?? 'IN_PROGRESS';
  const counted = options.counted ?? true;
  const record: any = {
    id: 'stocktake-direct-approve-test',
    stockTakeNumber: 'KK-2026-009',
    warehouseId,
    stockTakePeriod: '2026-12',
    stockTakeDate: new Date('2026-12-01'),
    stockTakerId: 'account-taker',
    status,
    note: null,
    approvedById: null,
    approvedAt: null,
    details: [
      {
        id: detailDown,
        materialCode: 'A4K',
        batchId: null,
        systemQuantity: new Prisma.Decimal('200'),
        actualQuantity: new Prisma.Decimal('190'),
        isCounted: counted,
        discrepancyQuantity: new Prisma.Decimal('-10'),
        discrepancyReason: 'Hao hụt trong vận chuyển',
      },
    ],
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    stockTakeNote: {
      findUnique: jest.fn().mockResolvedValue(record),
      update: jest
        .fn()
        .mockImplementation(async ({ data }: any) =>
          Object.assign({}, record, data),
        ),
    },
    stockTakeDetail: { update: jest.fn() },
    inventory: { update: jest.fn(), upsert: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    inventoryTransaction: { create: jest.fn(), createMany: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    stockTakeNote: tx.stockTakeNote,
    $transaction: jest.fn(async (work) => work(tx)),
  };
  const inventory = {
    getBalance: jest.fn().mockResolvedValue('200'),
    postInbound: jest.fn().mockResolvedValue(undefined),
    postOutbound: jest.fn().mockResolvedValue(undefined),
    postReturn: jest.fn(),
  };
  const catalog = {
    validateWarehouse: jest.fn().mockResolvedValue(warehouseId),
    validateLine: jest
      .fn()
      .mockResolvedValue({ materialCode: 'A4K', batchId: null }),
  };
  const service = new StocktakeService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    { catalog },
  );
  return { record, tx, prisma, inventory, service };
}

describe('StocktakeService.approve — duyệt THẲNG đợt IN_PROGRESS (BA 2026-12-06 V2.9)', () => {
  it('duyệt được ngay đợt IN_PROGRESS, không bắt buộc gọi submit trước', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });

    const result = await f.service.approve(approver, f.record.id);

    expect(result).toMatchObject({
      status: 'APPROVED',
      approvedById: approver.id,
    });
  });

  it('ghi đủ 2 dòng audit: STOCKTAKE_SUBMIT rồi STOCKTAKE_APPROVE', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });

    await f.service.approve(approver, f.record.id);

    expect(f.tx.auditLog.create).toHaveBeenCalledTimes(2);
    const actions = f.tx.auditLog.create.mock.calls.map(
      (call: any) => call[0].data.action,
    );
    expect(actions).toEqual(['STOCKTAKE_SUBMIT', 'STOCKTAKE_APPROVE']);
  });

  it('chuyển trạng thái IN_PROGRESS -> PENDING_APPROVAL -> APPROVED trong cùng transaction', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });

    await f.service.approve(approver, f.record.id);

    const updates = f.tx.stockTakeNote.update.mock.calls.map(
      (call: any) => call[0].data.status,
    );
    expect(updates).toEqual(['PENDING_APPROVAL', 'APPROVED']);
    expect(f.prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('ghi bút toán điều chỉnh như bình thường (delta âm -> xuất)', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });

    await f.service.approve(approver, f.record.id);

    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
    const outCall = f.inventory.postOutbound.mock.calls[0][1];
    expect(outCall.sourceType).toBe('STOCKTAKE_ADJUSTMENT');
    expect(outCall.sourceId).toBe(f.record.id);
    expect(outCall.lines).toEqual([
      {
        lineKey: detailDown,
        materialId: 'A4K',
        lotId: null,
        quantity: '10.000',
      },
    ]);
  });

  it('vẫn giữ ràng buộc: đợt chưa đếm đủ 100% dòng -> không được duyệt', async () => {
    const f = fixture({ status: 'IN_PROGRESS', counted: false });

    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject({
      response: { code: 'STOCKTAKE_INCOMPLETE' },
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    expect(f.inventory.postInbound).not.toHaveBeenCalled();
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });

  it('vẫn giữ ràng buộc: dòng lệch chưa có lý do -> không được duyệt', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });
    f.record.details[0].discrepancyReason = null;

    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject({
      response: { code: 'DISCREPANCY_REASON_REQUIRED' },
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });

  it('đợt APPROVED / CANCELLED vẫn bị từ chối (không duyệt lại)', async () => {
    for (const status of ['APPROVED', 'CANCELLED']) {
      const f = fixture({ status });
      await expect(
        f.service.approve(approver, f.record.id),
      ).rejects.toMatchObject({
        response: { code: 'STOCKTAKE_NOT_PENDING' },
      });
      expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    }
  });

  it('đợt PENDING_APPROVAL duyệt như cũ: chỉ 1 dòng audit, không có bước submit', async () => {
    const f = fixture({ status: 'PENDING_APPROVAL' });

    await f.service.approve(approver, f.record.id);

    expect(f.tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(f.tx.auditLog.create.mock.calls[0][0].data.action).toBe('STOCKTAKE_APPROVE');
    const updates = f.tx.stockTakeNote.update.mock.calls.map(
      (call: any) => call[0].data.status,
    );
    expect(updates).toEqual(['APPROVED']);
  });

  it('khóa dòng (FOR UPDATE) để chống 2 request duyệt song song', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });
    await f.service.approve(approver, f.record.id);
    expect(f.tx.$queryRaw).toHaveBeenCalled();
  });

  it('người chỉ có stocktake:manage (không có approve) không duyệt được thẳng', async () => {
    const f = fixture({ status: 'IN_PROGRESS' });
    const counter = {
      id: 'account-counter',
      permissions: ['stocktake:manage'],
      mustChangePassword: false,
    } as AuthUser;

    await expect(f.service.approve(counter, f.record.id)).rejects.toMatchObject({
      status: 403,
      response: { code: 'PERMISSION_DENIED' },
    });
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });
});
