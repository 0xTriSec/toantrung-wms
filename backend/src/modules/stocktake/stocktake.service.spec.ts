import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

const warehouseId = '20000000-0000-4000-8000-000000000001';
const detailId = '20000000-0000-4000-8000-000000000002';
const actor = {
  id: 'account-test',
  permissions: ['stocktake:manage'],
  mustChangePassword: false,
} as AuthUser;
const input = {
  warehouseId,
  stockTakeNumber: 'TEST-COUNT-1',
  stockTakePeriod: 'TEST-PERIOD',
  stockTakeDate: '2026-11-08',
  lines: [{ materialCode: 'TEST-M' }],
};

function fixture() {
  const record: any = {
    id: 'stocktake-test',
    stockTakeNumber: input.stockTakeNumber,
    warehouseId,
    stockTakePeriod: input.stockTakePeriod,
    stockTakeDate: new Date('2026-11-08'),
    stockTakerId: actor.id,
    status: 'IN_PROGRESS',
    note: null,
    details: [
      {
        id: detailId,
        materialCode: 'TEST-M',
        batchId: null,
        systemQuantity: new Prisma.Decimal('10.100'),
        actualQuantity: new Prisma.Decimal(0),
        isCounted: false,
        discrepancyQuantity: null,
        discrepancyReason: null,
      },
    ],
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    stockTakeNote: {
      create: jest.fn().mockResolvedValue(record),
      findUnique: jest.fn().mockResolvedValue(record),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([record]),
      update: jest
        .fn()
        .mockImplementation(async ({ data }: any) =>
          Object.assign({}, record, data),
        ),
    },
    stockTakeDetail: {
      update: jest
        .fn()
        .mockImplementation(async ({ data }) =>
          Object.assign(record.details[0], data),
        ),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    inventory: {
      update: jest.fn(),
      upsert: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    inventoryTransaction: { create: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    stockTakeNote: tx.stockTakeNote,
    $transaction: jest.fn(async (work) => work(tx)),
  };
  const inventory = {
    getBalance: jest.fn().mockResolvedValue('10.100'),
    postInbound: jest.fn(),
    postOutbound: jest.fn(),
    postReturn: jest.fn(),
  };
  const catalog = {
    validateWarehouse: jest.fn().mockResolvedValue(warehouseId),
    validateLine: jest
      .fn()
      .mockResolvedValue({ materialCode: 'TEST-M', batchId: null }),
  };
  const service = new StocktakeService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    { catalog },
  );
  return { record, tx, prisma, inventory, catalog, service };
}

describe('StocktakeService', () => {
  it('snapshots balances at repeatable read and creates explicit uncounted lines', async () => {
    const f = fixture();
    const result = await f.service.create(actor, input);
    expect(f.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
    expect(f.catalog.validateWarehouse).toHaveBeenCalledWith(
      f.tx,
      warehouseId,
    );
    expect(f.catalog.validateLine).toHaveBeenCalledWith(
      f.tx,
      'TEST-M',
      undefined,
    );
    expect(f.inventory.getBalance).toHaveBeenCalledWith(
      { context: f.tx },
      { warehouseId, materialId: 'TEST-M', lotId: null },
    );
    const data = f.tx.stockTakeNote.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      stockTakerId: actor.id,
      status: 'IN_PROGRESS',
    });
    expect(data.details.create[0].isCounted).toBe(false);
    expect(data.details.create[0].systemQuantity.toFixed(3)).toBe('10.100');
    expect(data.details.create[0].discrepancyQuantity).toBeNull();
    expect(result.lines[0]).toMatchObject({
      isCounted: false,
      actualQuantity: null,
      discrepancyQuantity: null,
    });
  });
  it.each([
    ['12.250', '2.150'],
    ['8.000', '-2.100'],
    ['10.100', '0.000'],
    ['0', '-10.100'],
  ])(
    'records actual %s and returns discrepancy %s',
    async (actualQuantity, discrepancyQuantity) => {
      const f = fixture();
      const result = await f.service.recordCounts(actor, f.record.id, {
        lines: [
          { detailId, actualQuantity, discrepancyReason: 'Test explanation' },
        ],
      });
      expect(result.lines[0]).toMatchObject({
        isCounted: true,
        actualQuantity: new Prisma.Decimal(actualQuantity).toFixed(3),
        discrepancyQuantity,
      });
      expect(
        f.tx.stockTakeDetail.update.mock.calls[0][0].data.discrepancyQuantity.toFixed(
          3,
        ),
      ).toBe(discrepancyQuantity);
      expect(
        f.tx.stockTakeDetail.update.mock.calls[0][0].data.discrepancyReason,
      ).toBe('Test explanation');
    },
  );
  it('retains precision at Decimal(18,3) limit', async () => {
    const f = fixture();
    f.record.details[0].systemQuantity = new Prisma.Decimal(
      '999999999999999.998',
    );
    const result = await f.service.recordCounts(actor, f.record.id, {
      lines: [{ detailId, actualQuantity: '999999999999999.999' }],
    });
    expect(result.lines[0].discrepancyQuantity).toBe('0.001');
  });
  it.each(['-1', '1.0001', '1e3', 'NaN', '1000000000000000'])(
    'rejects invalid actual quantity %s',
    async (actualQuantity) => {
      const f = fixture();
      await expect(
        f.service.recordCounts(actor, f.record.id, {
          lines: [{ detailId, actualQuantity }],
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(f.prisma.$transaction).not.toHaveBeenCalled();
    },
  );
  it('rejects duplicate selections', async () => {
    const f = fixture();
    await expect(
      f.service.create(actor, {
        ...input,
        lines: [...input.lines, ...input.lines],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('rejects invalid business date', async () => {
    const f = fixture();
    await expect(
      f.service.create(actor, { ...input, stockTakeDate: '2026-02-30' }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('rejects foreign detail IDs before any write', async () => {
    const f = fixture();
    await expect(
      f.service.recordCounts(actor, f.record.id, {
        lines: [{ detailId: warehouseId, actualQuantity: '0' }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(f.tx.stockTakeDetail.update).not.toHaveBeenCalled();
  });
  it('rejects duplicate detail IDs', async () => {
    const f = fixture();
    const line = { detailId, actualQuantity: '0' };
    await expect(
      f.service.recordCounts(actor, f.record.id, { lines: [line, line] }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('blocks recount without an audit contract', async () => {
    const f = fixture();
    f.record.details[0].isCounted = true;
    await expect(
      f.service.recordCounts(actor, f.record.id, {
        lines: [{ detailId, actualQuantity: '0' }],
      }),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_COUNTED' } });
  });
  it('blocks writes to completed stocktakes', async () => {
    const f = fixture();
    f.record.status = 'COMPLETED';
    await expect(
      f.service.recordCounts(actor, f.record.id, {
        lines: [{ detailId, actualQuantity: '0' }],
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('rejects missing permissions including approve-only actor', async () => {
    const f = fixture();
    const noPermission = { ...actor, permissions: ['stocktake:approve'] };
    await expect(f.service.create(noPermission, input)).rejects.toMatchObject({
      status: 403,
    });
    await expect(f.service.get(noPermission, 'test')).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      f.service.recordCounts(noPermission, 'test', { lines: [] }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      f.service.submit(noPermission, 'test'),
    ).rejects.toMatchObject({ status: 403 });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('rejects approve without approve permission', async () => {
    const f = fixture();
    await expect(f.service.approve(actor, 'test')).rejects.toMatchObject({
      status: 403,
    });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('submit moves IN_PROGRESS to PENDING_APPROVAL when fully counted with reasons', async () => {
    const f = fixture();
    f.record.details[0].isCounted = true;
    f.record.details[0].actualQuantity = new Prisma.Decimal('12.250');
    f.record.details[0].discrepancyQuantity = new Prisma.Decimal('2.150');
    f.record.details[0].discrepancyReason = 'Lech kiem dem';
    const result = await f.service.submit(actor, f.record.id);
    expect(f.tx.stockTakeNote.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: f.record.id },
        data: { status: 'PENDING_APPROVAL' },
      }),
    );
    expect(result).toMatchObject({ status: 'PENDING_APPROVAL' });
  });
  it('submit rejects uncounted lines before any write', async () => {
    const f = fixture();
    await expect(f.service.submit(actor, f.record.id)).rejects.toMatchObject({
      response: { code: 'STOCKTAKE_INCOMPLETE' },
    });
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });
  it('submit requires a reason for every nonzero discrepancy', async () => {
    const f = fixture();
    f.record.details[0].isCounted = true;
    f.record.details[0].actualQuantity = new Prisma.Decimal('12.250');
    f.record.details[0].discrepancyQuantity = new Prisma.Decimal('2.150');
    f.record.details[0].discrepancyReason = null;
    await expect(f.service.submit(actor, f.record.id)).rejects.toMatchObject({
      response: { code: 'DISCREPANCY_REASON_REQUIRED' },
    });
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });
  it('submit blocks already submitted stocktakes', async () => {
    const f = fixture();
    f.record.status = 'PENDING_APPROVAL';
    await expect(f.service.submit(actor, f.record.id)).rejects.toMatchObject({
      status: 409,
    });
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });
  it('approve moves PENDING_APPROVAL to APPROVED with actor audit', async () => {
    const f = fixture();
    const approver = {
      id: 'general-test',
      permissions: ['stocktake:manage', 'stocktake:approve'],
      mustChangePassword: false,
    } as AuthUser;
    f.record.status = 'PENDING_APPROVAL';
    const result = await f.service.approve(approver, f.record.id);
    expect(f.tx.stockTakeNote.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: f.record.id },
        data: expect.objectContaining({
          status: 'APPROVED',
          approvedById: approver.id,
        }),
      }),
    );
    expect(result).toMatchObject({
      status: 'APPROVED',
      approvedById: approver.id,
    });
  });
  it('approve rejects approval before pending', async () => {
    const f = fixture();
    const approver = {
      id: 'general-test',
      permissions: ['stocktake:approve'],
      mustChangePassword: false,
    } as AuthUser;
    await expect(f.service.approve(approver, f.record.id)).rejects.toMatchObject(
      {
        response: { code: 'STOCKTAKE_NOT_PENDING' },
      },
    );
    expect(f.tx.stockTakeNote.update).not.toHaveBeenCalled();
  });
  it('rejects a count when the audit insert fails in its transaction', async () => {
    const f = fixture();
    const error = new Error('Test audit insert failure');
    f.tx.auditLog.create.mockRejectedValueOnce(error);

    await expect(
      f.service.recordCounts(actor, f.record.id, {
        lines: [{ detailId, actualQuantity: '10.100' }],
      }),
    ).rejects.toBe(error);
    expect(f.tx.auditLog.create).toHaveBeenCalledTimes(1);
  });
  it('does not write Inventory or movements on create, count, list or get', async () => {
    const f = fixture();
    await f.service.create(actor, input);
    await f.service.recordCounts(actor, f.record.id, {
      lines: [{ detailId, actualQuantity: '0' }],
    });
    await f.service.list(actor, {} as any);
    await f.service.get(actor, f.record.id);
    for (const method of Object.values(f.tx.inventory))
      expect(method).not.toHaveBeenCalled();
    for (const method of Object.values(f.tx.inventoryTransaction))
      expect(method).not.toHaveBeenCalled();
    expect(f.inventory.postInbound).not.toHaveBeenCalled();
    expect(f.inventory.postOutbound).not.toHaveBeenCalled();
    expect(f.inventory.postReturn).not.toHaveBeenCalled();
  });
});
