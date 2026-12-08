import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

/**
 * BA 2026-12-06 — V2 (khoá đợt) + V3 (duyệt ghi bút toán điều chỉnh) + V4.
 *
 * Quyết định BA:
 *  1. Duyệt chênh lệch PHẢI ghi bút toán điều chỉnh để tồn hệ thống bằng
 *     số thực kiểm (BR-010). Thay thế ghi chú cũ "tồn kho không tự đổi sau
 *     khi duyệt".
 *  2. Dùng DELTA = actualQuantity - systemQuantity (số chụp lúc đếm), KHÔNG
 *     ghi đè tuyệt đ�ối -> giữ đúng phát sinh nhập/xuất giữa lúc đếm và lúc
 *     duyệt.
 *  3. Idempotent: sourceType='STOCKTAKE_ADJUSTMENT', sourceId = id phiếu kiểm
 *     kê, sourceLineKey = id dòng chi tiết.
 *  4. Đợt đã gửi duyệt / đã duyệt / đã hủy -> 409 STOCKTAKE_LOCKED.
 */

const warehouseId = '30000000-0000-4000-8000-000000000001';
const detailDown = '30000000-0000-4000-8000-000000000002';
const detailUp = '30000000-0000-4000-8000-000000000003';
const detailSame = '30000000-0000-4000-8000-000000000004';

const approver = {
  id: 'account-approver',
  permissions: ['stocktake:manage', 'stocktake:approve'],
  mustChangePassword: false,
} as AuthUser;

function fixture(options: { status?: string; counted?: boolean } = {}) {
  const status = options.status ?? 'PENDING_APPROVAL';
  const counted = options.counted ?? true;
  const record: any = {
    id: 'stocktake-approve-test',
    stockTakeNumber: 'KK-2026-001',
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
      {
        id: detailUp,
        materialCode: 'A500',
        batchId: null,
        systemQuantity: new Prisma.Decimal('13'),
        actualQuantity: new Prisma.Decimal('15'),
        isCounted: counted,
        discrepancyQuantity: new Prisma.Decimal('2'),
        discrepancyReason: 'Có vật tư chưa nhập ký',
      },
      {
        id: detailSame,
        materialCode: 'A100',
        batchId: null,
        systemQuantity: new Prisma.Decimal('14'),
        actualQuantity: new Prisma.Decimal('14'),
        isCounted: counted,
        discrepancyQuantity: new Prisma.Decimal('0'),
        discrepancyReason: null,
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

describe('StocktakeService.approve — ghi bút toán điều chỉnh (BA 2026-12-06)', () => {
  it('ghi bút toán điều chỉnh theo DELTA, tách theo dấu (xuất / nhập)', async () => {
    const f = fixture();

    const result = await f.service.approve(approver, f.record.id);

    // Sổ 200, đếm 190 -> ghi XUẤT 10 (delta âm).
    expect(f.inventory.postOutbound).toHaveBeenCalledTimes(1);
    const outCall = f.inventory.postOutbound.mock.calls[0][1];
    expect(outCall.sourceType).toBe('STOCKTAKE_ADJUSTMENT');
    expect(outCall.sourceId).toBe(f.record.id);
    expect(outCall.warehouseId).toBe(warehouseId);
    expect(outCall.performedById).toBe(approver.id);
    expect(outCall.lines).toEqual([
      {
        lineKey: detailDown,
        materialId: 'A4K',
        lotId: null,
        quantity: '10.000',
      },
    ]);

    // Sổ 13, đếm 15 -> ghi NHẬP 2 (delta dương).
    expect(f.inventory.postInbound).toHaveBeenCalledTimes(1);
    const inCall = f.inventory.postInbound.mock.calls[0][1];
    expect(inCall.sourceType).toBe('STOCKTAKE_ADJUSTMENT');
    expect(inCall.lines).toEqual([
      {
        lineKey: detailUp,
        materialId: 'A500',
        lotId: null,
        quantity: '2.000',
      },
    ]);

    // Dòng khớp (14 = 14) KHÔNG sinh bút toán.
    const allLines = [...outCall.lines, ...inCall.lines].map((l: any) => l.lineKey);
    expect(allLines).not.toContain(detailSame);

    expect(result).toMatchObject({ status: 'APPROVED', approvedById: approver.id });
  });

  it('dùng DELTA (số chụp lúc đếm) chứ không ghi đè tuyệt đối', async () => {
    const f = fixture();
    // Sổ lúc đếm = 200, thực kiểm = 190 -> delta -10 (KHÔNG phải -190).
    await f.service.approve(approver, f.record.id);
    const outCall = f.inventory.postOutbound.mock.calls[0][1];
    expect(outCall.lines[0].quantity).toBe('10.000');
  });

  it('đổi trạng thái sang APPROVED trong CÙNG transaction với bút toán', async () => {
    const f = fixture();
    await f.service.approve(approver, f.record.id);
    expect(f.tx.stockTakeNote.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: f.record.id },
        data: expect.objectContaining({
          status: 'APPROVED',
          approvedById: approver.id,
        }),
      }),
    );
    // Khóa dòng để chống 2 request song song.
    expect(f.tx.$queryRaw).toHaveBeenCalled();
  });

  it('ghi audit_logs cho hành động duyệt kèm số dòng điều chỉnh', async () => {
    const f = fixture();
    await f.service.approve(approver, f.record.id);
    expect(f.tx.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = f.tx.auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe('STOCKTAKE_APPROVE');
    expect(audit.entity).toBe('stocktake');
    expect(audit.entityId).toBe(f.record.id);
    expect(audit.detail).toMatchObject({
      adjustedInboundLines: 1,
      adjustedOutboundLines: 1,
    });
  });

  it('từ chối duyệt khi dòng lệch chưa có nguyên nhân giải trình', async () => {
    const f = fixture();
    f.record.details[0].discrepancyReason = null;
    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject({
      response: { code: 'DISCREPANCY_REASON_REQUIRED' },
    });
    expect(f.inventory.postInbound).not.toHaveBeenCalled();
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });

  it('không ghi bút toán khi delta bằng 0 ở mọi dòng', async () => {
    const f = fixture();
    for (const line of f.record.details) {
      line.actualQuantity = line.systemQuantity;
      line.discrepancyQuantity = new Prisma.Decimal('0');
      line.discrepancyReason = null;
    }
    await f.service.approve(approver, f.record.id);
    expect(f.inventory.postInbound).not.toHaveBeenCalled();
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    expect(f.tx.stockTakeNote.update).toHaveBeenCalled();
  });

  it('từ chối duyệt 2 lần (đợt đã APPROVED) -> không ghi bút toán lần 2', async () => {
    const f = fixture({ status: 'APPROVED' });
    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject({
      response: { code: 'STOCKTAKE_NOT_PENDING' },
    });
    expect(f.inventory.postInbound).not.toHaveBeenCalled();
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
  });

  it('rollback toàn bộ khi bút toán điều chỉnh làm tồn âm (409 INSUFFICIENT_STOCK)', async () => {
    const f = fixture();
    f.inventory.postOutbound.mockRejectedValueOnce(
      Object.assign(new Error('Tồn kho không đủ cho vật tư A4K'), {
        status: 409,
        response: { statusCode: 409, code: 'INSUFFICIENT_STOCK' },
      }),
    );
    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject({
      response: { code: 'INSUFFICIENT_STOCK' },
    });
    // Không đổi trạng thái đợt, không ghi nửa chừng.
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });

  it('chỉ người có stocktake:approve mới duyệt được', async () => {
    const f = fixture();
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

describe('StocktakeService — khoá đợt đã gửi duyệt / đã chốt (BA 2026-12-06)', () => {
  it('PATCH counts trên đợt đã gửi duyệt -> 409 STOCKTAKE_LOCKED', async () => {
    const f = fixture({ status: 'PENDING_APPROVAL' });
    await expect(
      f.service.recordCounts(
        {
          id: 'account-taker',
          permissions: ['stocktake:manage'],
          mustChangePassword: false,
        } as AuthUser,
        f.record.id,
        { lines: [{ detailId: detailDown, actualQuantity: '100' }] },
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'STOCKTAKE_LOCKED' },
    });
  });

  it('PATCH counts trên đợt đã duyệt -> 409 STOCKTAKE_LOCKED', async () => {
    const f = fixture({ status: 'APPROVED' });
    await expect(
      f.service.recordCounts(
        {
          id: 'account-taker',
          permissions: ['stocktake:manage'],
          mustChangePassword: false,
        } as AuthUser,
        f.record.id,
        { lines: [{ detailId: detailDown, actualQuantity: '100' }] },
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'STOCKTAKE_LOCKED' },
    });
  });

  it('submit trên đợt đã duyệt -> 409 STOCKTAKE_LOCKED', async () => {
    const f = fixture({ status: 'APPROVED' });
    await expect(
      f.service.submit(
        {
          id: 'account-taker',
          permissions: ['stocktake:manage'],
          mustChangePassword: false,
        } as AuthUser,
        f.record.id,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'STOCKTAKE_LOCKED' },
    });
  });

  it('cancel trên đợt đã duyệt -> 409 STOCKTAKE_ALREADY_APPROVED', async () => {
    const f = fixture({ status: 'APPROVED' });
    await expect(
      f.service.cancel(
        approver,
        f.record.id,
        { reason: 'Nhập nhầm kho, tạo lại đợt khác' },
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'STOCKTAKE_ALREADY_APPROVED' },
    });
  });
});
