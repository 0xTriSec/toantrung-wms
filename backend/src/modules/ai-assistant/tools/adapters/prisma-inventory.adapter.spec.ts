import { Prisma } from '@prisma/client';
import {
  PrismaInventoryAdapter,
  defaultActualStockSource,
} from './prisma-inventory.adapter';

/**
 * Test adapter goc kiem tra bug. Tap trung vao:
 *  1. Query warehouse phai lay `id` de khop duoc stocktake theo kho.
 *  2. So luong Decimal cua Prisma phai duoc chuyen ve number an toan.
 *  3. Ton so khong doc duoc thi phai bao "thieu so lieu", khong phai "het hang".
 */

type Row = Record<string, unknown>;

function makeAdapter(overrides: {
  warehouses?: Row[];
  stockTakeDetails?: Row[];
  materials?: Row[];
  materialThresholds?: Row[];
  warehouseThresholds?: Row[];
} = {}) {
  const warehouses = overrides.warehouses ?? [
    { id: 'wh-1', warehouseCode: 'KHOA', warehouseType: 'NORMAL' },
    { id: 'wh-2', warehouseCode: 'KHOC', warehouseType: 'RETURNS' },
  ];
  const stockTakeDetails = overrides.stockTakeDetails ?? [];
  const materials = overrides.materials ?? [];
  const materialThresholds = overrides.materialThresholds ?? [];
  const warehouseThresholds = overrides.warehouseThresholds ?? [];

  const prisma: any = {
    inventoryTransaction: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    materialThreshold: {
      findMany: jest.fn().mockResolvedValue(materialThresholds),
    },
    // H3: ngưỡng riêng theo kho (model `warehouseThreshold`).
    warehouseThreshold: {
      findMany: jest.fn().mockResolvedValue(warehouseThresholds),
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

    it('chuyen so luong Decimal cua Prisma thanh number mot cach an toan', async () => {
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

    // H3 (câu 40): ngưỡng RIÊNG theo kho phải ưu tiên ngưỡng chung theo mã.
    it('uu tien nguong rieng theo kho truoc nguong chung theo ma', async () => {
      const { adapter } = makeAdapter({
        materialThresholds: [
          { materialCode: 'MAT-1', groupCode: 'C', safetyMonths: 6 },
        ],
        warehouseThresholds: [
          {
            warehouse: { warehouseCode: 'KHOA' },
            materialCode: 'MAT-1',
            groupCode: 'E',
            safetyMonths: 3,
          },
        ],
      });

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(result.items[0].thresholdSource).toBe('WAREHOUSE');
      expect(result.items[0].configuredGroupCode).toBe('E');
    });

    it('dung nguong chung theo ma khi kho chua co nguong rieng', async () => {
      const { adapter } = makeAdapter({
        materialThresholds: [
          { materialCode: 'MAT-1', groupCode: 'C', safetyMonths: 6 },
        ],
      });

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(result.items[0].thresholdSource).toBe('MATERIAL');
      expect(result.items[0].configuredGroupCode).toBe('C');
    });

    it('dung cong thuc A-H khi khong co nguong nao', async () => {
      const { adapter } = makeAdapter();

      const result = await adapter.getLowStockAlerts({ to: '2026-09-24' });

      expect(result.items[0].thresholdSource).toBe('COMPUTED');
      expect(result.items[0].configuredGroupCode).toBeNull();
    });
  });
});
