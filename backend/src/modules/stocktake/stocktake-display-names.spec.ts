import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

// RED G4/G2d: phan hoi kiem ke phai kem TEN nguoi de hien thi (additive, khong doi truong cu).
const actor = {
  id: 'actor-g2',
  username: 'ketoankho01',
  fullName: 'Ke toan kho 01',
  permissions: ['stocktake:manage'],
  mustChangePassword: false,
} as unknown as AuthUser;

function fixture() {
  const record: any = {
    id: 'st-g2',
    stockTakeNumber: 'KK-KCTY-20261120-QKKT',
    warehouseId: 'wh-1',
    warehouse: { warehouseCode: 'KCTY', warehouseName: 'Kho KCTY' },
    stockTakePeriod: '2026-11',
    stockTakeDate: new Date('2026-11-20'),
    stockTakerId: actor.id,
    stockTaker: { fullName: 'Ke toan kho 01', username: 'ketoankho01' },
    status: 'IN_PROGRESS',
    note: null,
    approvedById: null,
    approvedAt: null,
    approvedBy: null,
    details: [
      {
        id: 'line-g2',
        materialCode: 'A100',
        material: { name: 'Vat tu A100', unit: 'Cai' },
        batchId: null,
        batch: null,
        systemQuantity: new Prisma.Decimal('17.000'),
        actualQuantity: new Prisma.Decimal(0),
        isCounted: false,
        discrepancyQuantity: null,
        discrepancyReason: null,
        countedById: null,
        countedAt: null,
        countedBy: null,
      },
    ],
  };
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    stockTakeNote: {
      create: jest.fn().mockResolvedValue(record),
      findUnique: jest.fn().mockResolvedValue(record),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([record]),
      update: jest.fn().mockImplementation(async ({ data }: any) => Object.assign({}, record, data)),
    },
    stockTakeDetail: { update: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    inventory: { update: jest.fn(), upsert: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    inventoryTransaction: { create: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    stockTakeNote: tx.stockTakeNote,
    $transaction: jest.fn(async (work: any) => work(tx)),
  };
  const inventory = { getBalance: jest.fn().mockResolvedValue('17.000'), postInbound: jest.fn(), postOutbound: jest.fn(), postReturn: jest.fn() };
  const catalog = {
    validateWarehouse: jest.fn().mockResolvedValue('wh-1'),
    validateLine: jest.fn().mockResolvedValue({ materialCode: 'A100', batchId: null }),
  };
  const service = new StocktakeService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryCoreService,
    { catalog } as any,
  );
  return { service };
}

describe('G2d stocktake display names (additive)', () => {
  it('create/list/get tra kem TEN nguoi phu trach va nguoi duyet', async () => {
    const f = fixture();
    const created: any = await f.service.create(actor, {
      warehouseId: 'KCTY',
      stockTakeNumber: 'KK-KCTY-20261120-QKKT',
      stockTakePeriod: '2026-11',
      stockTakeDate: '2026-11-20',
      lines: [{ materialCode: 'A100' }],
    });
    expect(created.stockTakerName).toBe('Ke toan kho 01');
    expect('approvedByName' in created).toBe(true);
  });
  it('list kem ten, khong mat truong cu', async () => {
    const f = fixture();
    const page: any = await f.service.list(actor, { page: 1, pageSize: 20 } as any);
    expect(page.items[0].stockTakerName).toBe('Ke toan kho 01');
    expect(page.items[0].stockTakerId).toBe(actor.id);
    expect(page.items[0].stockTakeNumber).toBe('KK-KCTY-20261120-QKKT');
  });
});
