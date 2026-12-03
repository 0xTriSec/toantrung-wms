import { Prisma } from '@prisma/client';
import {
  PrismaInventoryAdapter,
  defaultActualStockSource,
} from './prisma-inventory.adapter';

/**
 * Test adapter goc kiem tra bug. Tap trung vao:
 *  1. Query warehouse phai lay `id` de khop duoc stocktake theo kho.
 *  2. So luong thuc kiem phai cong bang Decimal, khong chuyen sang Number.
 *  3. Ton so khong doc duoc thi phai bao "thieu so lieu", khong phai "het hang".
 */

type Row = Record<string, unknown>;

function makeAdapter(overrides: {
  warehouses?: Row[];
  stockTakeDetails?: Row[];
  materials?: Row[];
  materialThresholds?: Row[];
} = {}) {
  const warehouses = overrides.warehouses ?? [
    { id: 'wh-1', warehouseCode: 'KHOA', warehouseType: 'NORMAL' },
    { id: 'wh-2', warehouseCode: 'KHOC', warehouseType: 'RETURNS' },
  ];
  // Give older one-detail fixtures stable session IDs; production reads real IDs.
  const stockTakeDetails = (overrides.stockTakeDetails ?? []).map((detail: any) => ({
    ...detail,
    stockTake: { ...detail.stockTake,
      id: detail.stockTake?.id ?? detail.stockTakeId ??
        ['fixture', detail.stockTake?.warehouseId, String(detail.stockTake?.stockTakeDate)].join('|'),
    },
  }));
  const materials = overrides.materials ?? [];
  const materialThresholds = overrides.materialThresholds ?? [];

  const prisma: any = {
    inventoryTransaction: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    materialThreshold: {
      findMany: jest.fn().mockResolvedValue(materialThresholds),
    },
    material: {
      findMany: jest.fn().mockResolvedValue(materials),
    },
    warehouse: {
      findMany: jest.fn().mockResolvedValue(warehouses),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    stockTakeDetail: {
      findMany: jest.fn().mockResolvedValue(stockTakeDetails),
    },
    inventory: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const adapter = new PrismaInventoryAdapter(prisma as any);
  // Ghi de getPeriodSummary de tap trung vao logic sap xep thuc kiem.
  (adapter as any).getPeriodSummary = jest.fn().mockResolvedValue({
    from: '2026-01-01',
    to: '2026-09-24',
    asOf: '2026-09-24',
    groups: [
      {
        materialCode: 'MAT-1',
        materialName: 'Vat tu 1',
        warehouseCode: 'KHOA',
        opening: '0.000',
        inbound: '100.000',
        outbound: '20.000',
        closing: '80.000',
      },
    ],
  });

  return { adapter, prisma };
}

describe('GD5 - prisma inventory adapter', () => {
  const env = process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE;
  afterEach(() => {
    if (env === undefined) delete process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE;
    else process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE = env;
    jest.restoreAllMocks();
  });

  describe('defaultActualStockSource', () => {
    it('mac dinh la LEDGER khi bien moi truong khong duoc dat', () => {
      delete process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE;
      expect(defaultActualStockSource()).toBe('LEDGER');
    });

    it('tra LEDGER khi bien moi truong co gia tri rong', () => {
      process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE = '   ';
      expect(defaultActualStockSource()).toBe('LEDGER');
    });

    it('tra LEDGER khi bien moi truong khong hop le', () => {
      process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE = 'SOMETHING_ELSE';
      expect(defaultActualStockSource()).toBe('LEDGER');
    });

    it('tra APPROVED_COUNT khi bien moi truong hop le (khong phan biet hoa thuong)', () => {
      process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE = 'approved_count';
      expect(defaultActualStockSource()).toBe('APPROVED_COUNT');
    });
  });

  describe('getLowStockAlerts', () => {
    it('query warehouse phai chon ca id de khop thuc kiem theo kho', async () => {
      const { adapter, prisma } = makeAdapter();
      await adapter.getLowStockAlerts({ to: '2026-09-24' });

      const call = prisma.warehouse.findMany.mock.calls[0][0];
      expect(call.select).toHaveProperty('id');
      expect(call.select).toHaveProperty('warehouseCode');
      expect(call.select).toHaveProperty('warehouseType');
    });

    it('khong gop thuc kiem cua cac kho khac nhau khi dung APPROVED_COUNT', async () => {
      const { adapter } = makeAdapter({
        stockTakeDetails: [
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('5.000'),
            countedAt: new Date('2026-09-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-01T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-1',
            },
          },
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('7.000'),
            countedAt: new Date('2026-09-02T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-02T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-2',
            },
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({
        to: '2026-09-24',
        actualStockSource: 'APPROVED_COUNT',
      });

      const item = result.items[0];
      // Kho cua dong hien tai la KHOA (wh-1) -> phai dung so luong cua wh-1.
      expect(item.actualCountDate).toBe('2026-09-01T00:00:00.000Z');
      expect(item.status).not.toBe('HẾT HÀNG');
    });

    it('giu so luong thuc kiem cua Prisma duoi dang Decimal/chuôi', async () => {
      const { adapter } = makeAdapter({
        stockTakeDetails: [
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('12.500'),
            countedAt: new Date('2026-09-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-01T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-1',
            },
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({
        to: '2026-09-24',
        actualStockSource: 'APPROVED_COUNT',
      });

      const item = result.items[0];
      expect(Number.isNaN(Number(item.closing))).toBe(false);
      expect(item.closing).toBe('12.5');
    });

    it('bo qua phieu thuc kiem chua duyet duy nhat', async () => {
      const { adapter } = makeAdapter({
        stockTakeDetails: [
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('1.000'),
            countedAt: new Date('2026-09-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-01T00:00:00Z'),
              status: 'PENDING_APPROVAL',
              warehouseId: 'wh-1',
            },
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({
        to: '2026-09-24',
        actualStockSource: 'APPROVED_COUNT',
      });

      // Phieu chua duyet khong duoc dung -> phai lui ve ton so.
      expect(result.items[0].closing).toBe('80.000');
      expect(result.items[0].actualCountDate).toBeNull();
    });

    it('lay thuc kiem gan nhat khi co nhieu phieu da duyet', async () => {
      const { adapter } = makeAdapter({
        stockTakeDetails: [
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('30.000'),
            countedAt: new Date('2026-08-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-08-01T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-1',
            },
          },
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('10.000'),
            countedAt: new Date('2026-09-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-01T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-1',
            },
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({
        to: '2026-09-24',
        actualStockSource: 'APPROVED_COUNT',
      });

      expect(result.items[0].closing).toBe('10');
      expect(result.items[0].actualCountDate).toBe('2026-09-01T00:00:00.000Z');
    });

    it('khong dung phieu thuc kiem khi nguon mac dinh la LEDGER', async () => {
      delete process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE;
      const { adapter, prisma } = makeAdapter({
        stockTakeDetails: [
          {
            materialCode: 'MAT-1',
            actualQuantity: new Prisma.Decimal('1.000'),
            countedAt: new Date('2026-09-01T00:00:00Z'),
            stockTake: {
              stockTakeDate: new Date('2026-09-01T00:00:00Z'),
              status: 'APPROVED',
              warehouseId: 'wh-1',
            },
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(prisma.stockTakeDetail.findMany).not.toHaveBeenCalled();
      expect(result.items[0].closing).toBe('80.000');
    });

    it('xuat outbound rong thi vao nhom G, khong phai nhom F', async () => {
      const { adapter } = makeAdapter();
      (adapter as any).getPeriodSummary = jest.fn().mockResolvedValue({
        from: '2026-01-01',
        to: '2026-09-24',
        asOf: '2026-09-24',
        groups: [
          {
            materialCode: 'MAT-1',
            materialName: 'Vat tu 1',
            warehouseCode: 'KHOA',
            opening: '0.000',
            inbound: '100.000',
            outbound: null,
            closing: '80.000',
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(result.items[0].groupCode).toBe('G');
      expect(result.items[0].status).toBe('Thiếu số liệu – cần bổ sung');
      expect(result.items[0].avgOutboundPerMonth).toBe('');
    });

    it('xuat outbound bang 0 thi vao nhom F', async () => {
      const { adapter } = makeAdapter();
      (adapter as any).getPeriodSummary = jest.fn().mockResolvedValue({
        from: '2026-01-01',
        to: '2026-09-24',
        asOf: '2026-09-24',
        groups: [
          {
            materialCode: 'MAT-1',
            materialName: 'Vat tu 1',
            warehouseCode: 'KHOA',
            opening: '0.000',
            inbound: '100.000',
            outbound: '0.000',
            closing: '80.000',
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(result.items[0].groupCode).toBe('F');
      expect(result.items[0].avgOutboundPerMonth).toBe('0.000');
    });
  });
});

describe('PR #101 approved count regressions', () => {
  const detail = (session: string, date: string, quantity: string, extra: Record<string, any> = {}) => ({
    stockTakeId: session, materialCode: 'MAT-1', actualQuantity: new Prisma.Decimal(quantity),
    countedAt: new Date(date),
    stockTake: { id: session, stockTakeDate: new Date(date), warehouseId: 'wh-1', status: 'APPROVED', ...extra },
  });
  const read = (adapter: PrismaInventoryAdapter) => adapter.getLowStockAlerts({
    to: '2026-09-24', actualStockSource: 'APPROVED_COUNT',
  });

  it('sums all batches of the same approved session without depending on detail order or countedAt', async () => {
    const first = detail('latest', '2026-09-20T00:00:00Z', '0.1');
    const second = detail('latest', '2026-09-20T00:00:00Z', '0.2');
    first.countedAt = new Date('2026-09-21T12:00:00Z');
    second.countedAt = new Date('2026-09-20T01:00:00Z');
    for (const rows of [[first, second], [second, first]]) {
      const { adapter, prisma } = makeAdapter({ stockTakeDetails: rows });
      const result = await read(adapter);
      expect(result.items[0]).toMatchObject({ closing: '0.3', actualCountDate: '2026-09-20T00:00:00.000Z' });
      expect(prisma.stockTakeDetail.findMany.mock.calls[0][0]).toMatchObject({
        select: { stockTakeId: true, stockTake: { select: { id: true, stockTakeDate: true, approvedAt: true } } },
        where: { stockTake: { status: 'APPROVED', stockTakeDate: { lte: new Date('2026-09-24T23:59:59.999+07:00') } } },
      });
    }
  });

  it('uses only all lots of the newest session, even when older details were edited later', async () => {
    const old = detail('old', '2026-09-01T00:00:00Z', '999');
    old.countedAt = new Date('2026-09-24T12:00:00Z');
    const { adapter } = makeAdapter({ stockTakeDetails: [
      detail('latest', '2026-09-20T00:00:00Z', '1.001'), old,
      detail('latest', '2026-09-20T00:00:00Z', '2.002'),
      detail('old', '2026-09-01T00:00:00Z', '1000'),
    ] });
    expect((await read(adapter)).items[0]).toMatchObject({ closing: '3.003', actualCountDate: '2026-09-20T00:00:00.000Z' });
  });

  it('excludes sessions after to and falls back to the ledger if none are eligible', async () => {
    const future = detail('future', '2026-09-25T00:00:00Z', '999');
    const { adapter } = makeAdapter({ stockTakeDetails: [future] });
    expect((await read(adapter)).items[0]).toMatchObject({ closing: '80.000', actualCountDate: null });
    const { adapter: withPast } = makeAdapter({ stockTakeDetails: [future, detail('past', '2026-09-24T00:00:00Z', '4.125')] });
    expect((await read(withPast)).items[0]).toMatchObject({ closing: '4.125', actualCountDate: '2026-09-24T00:00:00.000Z' });
  });

  it('retains fractional precision for large multi-lot quantities', async () => {
    const { adapter } = makeAdapter({ stockTakeDetails: [
      detail('latest', '2026-09-20T00:00:00Z', '999999999999999.001'),
      detail('latest', '2026-09-20T00:00:00Z', '0.002'),
    ] });
    expect((await read(adapter)).items[0].closing).toBe('999999999999999.003');
  });

  it('uses approval time to distinguish same-day sessions, without summing the older session', async () => {
    const { adapter } = makeAdapter({ stockTakeDetails: [
      detail('earlier', '2026-09-20T00:00:00Z', '999', { approvedAt: new Date('2026-09-21T01:00:00Z') }),
      detail('later', '2026-09-20T00:00:00Z', '1.1', { approvedAt: new Date('2026-09-21T02:00:00Z') }),
      detail('later', '2026-09-20T00:00:00Z', '2.2', { approvedAt: new Date('2026-09-21T02:00:00Z') }),
    ] });
    expect((await read(adapter)).items[0].closing).toBe('3.3');
  });

  it('uses ledger fallback when two different sessions have an indistinguishable latest rank', async () => {
    const { adapter } = makeAdapter({ stockTakeDetails: [
      detail('first', '2026-09-20T00:00:00Z', '1'), detail('second', '2026-09-20T00:00:00Z', '2'),
    ] });
    expect((await read(adapter)).items[0]).toMatchObject({ closing: '80.000', actualCountDate: null });
  });
});
