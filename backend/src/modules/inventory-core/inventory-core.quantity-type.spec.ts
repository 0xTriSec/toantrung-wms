import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InventoryCoreService } from './inventory-core.service';

/**
 * H1 (BA 2026-12-06): vật tư có quantity_type = INTEGER không được giao dịch
 * bằng số thập phân. Kiểm tra ở tầng InventoryCore để mọi luồng ghi tồn
 * (phiếu nhập, phiếu xuất, trả hàng, kiểm kê) đều bị chặn nhất quán.
 *
 * BA 2026-12-07: kiểm tra này do cờ `ENFORCE_QUANTITY_TYPE` điều khiển
 * (mặc định TẮT). Test bOTH trạng thái:
 *   - BẬT -> chặn số thập phân ở vật tư INTEGER (400 QUANTITY_MUST_BE_INTEGER).
 *   - TẮT -> hành vi như trước H1 (cho qua số thập phân).
 */
describe('InventoryCoreService — quantity type (H1)', () => {
  const service = new InventoryCoreService();
  const originalEnv = process.env.ENFORCE_QUANTITY_TYPE;

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.ENFORCE_QUANTITY_TYPE;
    else process.env.ENFORCE_QUANTITY_TYPE = originalEnv;
  });

  const prismaOps: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ closing_stock: new Prisma.Decimal(0) }]),
    account: { findFirst: jest.fn() },
    material: { findFirst: jest.fn() },
    projectSite: { findFirst: jest.fn() },
    warehouse: { findFirst: jest.fn() },
    batch: { findFirst: jest.fn() },
    inventoryTransaction: { findMany: jest.fn().mockResolvedValue([]), createMany: jest.fn().mockResolvedValue({}) },
    inventoryLedger: { create: jest.fn().mockResolvedValue({}) },
    inventoryBalance: { upsert: jest.fn().mockResolvedValue({}) },
    goodsReceiptNote: { findUnique: jest.fn().mockResolvedValue(null) },
    goodsIssueNote: { findUnique: jest.fn().mockResolvedValue(null) },
    materialReturn: { findUnique: jest.fn().mockResolvedValue(null) },
  };

  const tx = { context: prismaOps } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    prismaOps.$executeRaw.mockResolvedValue(1);
    prismaOps.account.findFirst.mockResolvedValue({ id: 'user-1' });
    prismaOps.material.findFirst.mockResolvedValue({ code: 'NHOMTHANH', quantityType: 'INTEGER' });
    prismaOps.projectSite.findFirst.mockResolvedValue(null);
    prismaOps.warehouse.findFirst.mockResolvedValue({ id: 'wh-1', code: 'KHO1' });
    prismaOps.batch.findFirst.mockResolvedValue(null);
    prismaOps.inventoryTransaction.findMany.mockResolvedValue([]);
    prismaOps.inventoryTransaction.createMany.mockResolvedValue({});
  });

  const line = (quantity: string) =>
    ({
      materialId: 'NHOMTHANH',
      quantity,
      unitPrice: '1000',
      lotId: null,
    }) as any;

  const header = (sourceType: any, sourceId: string) => ({
    sourceType,
    sourceId,
    warehouseId: 'wh-1',
    transactionDate: new Date('2026-12-07T00:00:00.000Z'),
    performedById: 'user-1',
  });

  it('[cờ BẬT] rejects a fractional quantity for an INTEGER material with QUANTITY_MUST_BE_INTEGER', async () => {
    process.env.ENFORCE_QUANTITY_TYPE = 'true';
    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V1'),
        lines: [line('5.5')],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        statusCode: 400,
        code: 'QUANTITY_MUST_BE_INTEGER',
      }),
    });
  });

  it('[cờ BẬT] rejects a fractional quantity for an INTEGER material on outbound too', async () => {
    process.env.ENFORCE_QUANTITY_TYPE = 'true';
    await expect(
      service.postOutbound(tx, {
        ...header('OUTBOUND_VOUCHER', 'P1'),
        lines: [line('0.5')],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        statusCode: 400,
        code: 'QUANTITY_MUST_BE_INTEGER',
      }),
    });
  });

  it('[cờ BẬT] rejects a fractional quantity on the return path', async () => {
    process.env.ENFORCE_QUANTITY_TYPE = 'true';
    await expect(
      service.postReturn(tx, {
        ...header('MATERIAL_RETURN', 'R1'),
        lines: [line('1.25')],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        statusCode: 400,
        code: 'QUANTITY_MUST_BE_INTEGER',
      }),
    });
  });

  it('[cờ TẮT] allows a fractional quantity for an INTEGER material (hành vi như trước H1)', async () => {
    process.env.ENFORCE_QUANTITY_TYPE = 'false';
    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V5'),
        lines: [line('5.5')],
      }),
    ).resolves.toBeUndefined();
  });

  it('[cờ TẮT] vẫn chặn số lượng <= 0 (định dạng, không đổi theo cờ)', async () => {
    process.env.ENFORCE_QUANTITY_TYPE = 'false';
    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V6'),
        lines: [line('0')],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INVALID_QUANTITY' }),
    });
  });

  it('allows a fractional quantity for a DECIMAL material', async () => {
    prismaOps.material.findFirst.mockResolvedValue({ code: 'NHOMTHANH', quantityType: 'DECIMAL' });

    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V2'),
        lines: [line('5.5')],
      }),
    ).resolves.toBeUndefined();
  });

  it('accepts an integer quantity for an INTEGER material', async () => {
    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V3'),
        lines: [line('5')],
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects an over-precise decimal (>3 decimal places)', async () => {
    prismaOps.material.findFirst.mockResolvedValue({ code: 'NHOMTHANH', quantityType: 'DECIMAL' });

    await expect(
      service.postInbound(tx, {
        ...header('INBOUND_VOUCHER', 'V4'),
        lines: [line('0.0001')],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps decimal arithmetic exact (no float drift)', () => {
    const sum = new Prisma.Decimal('0.1').plus(new Prisma.Decimal('0.2'));
    expect(sum.toString()).toBe('0.3');
  });
});
