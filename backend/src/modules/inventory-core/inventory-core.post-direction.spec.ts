import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { InventoryCoreService } from './inventory-core.service';

/**
 * BA 2026-12-06 (V2.13) — Hồi quy bug 409 khi duyệt kiểm kê có CẢ dòng
 * TĂNG và dòng GIẢM.
 *
 * LỖI GỐC:
 * `InventoryCoreService.post()` tìm bản ghi idempotency bằng
 * `where: { sourceType, sourceId }` — KHÔNG lọc theo chiều giao dịch.
 *
 * Phiếu kiểm kê ghi bút toán điều chỉnh theo DẤU delta:
 *   - delta > 0 -> postInbound  (transaction_type = 'IN')
 *   - delta < 0 -> postOutbound (transaction_type = 'OUT')
 * Cả hai lần dùng CHUNG `sourceId` = id phiếu kiểm kê (để truy vết được về
 * phiếu gốc qua `source_type` + `source_id`).
 *
 * Nên với đợt có cả tăng và giảm:
 *   1. postInbound ghi 2 dòng (giả sử dòng tăng).
 *   2. postOutbound thấy `existing.length = 2` nhưng `lines.length = 1`
 *      (dòng giảm) -> `samePosting` false -> 409
 *      INVENTORY_SOURCE_ALREADY_POSTED -> KHÔNG DUYỆT ĐƯỢC.
 *
 * CÁCH SỬA: lọc `existing` theo `transactionType = direction`. Mỗi dòng chi
 * tiết chỉ có 1 delta nên chỉ thuộc 1 chiều -> ràng buộc unique
 * (source_type, source_id, source_line_key) vẫn nguyên vẹn.
 */

const warehouseId = '30000000-0000-4000-8000-000000000001';
const accountId = '30000000-0000-4000-8000-000000000002';
const sourceId = '30000000-0000-4000-8000-000000000004';

function makeService(existingRows: any[]) {
  const client = {
    $executeRaw: jest.fn().mockResolvedValue(0),
    // applyBalanceDelta dùng $queryRaw UPDATE ... RETURNING closing_stock
    $queryRaw: jest.fn().mockResolvedValue([{ closing_stock: new Prisma.Decimal('1000') }]),
    account: { findFirst: jest.fn().mockResolvedValue({ id: accountId }) },
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: warehouseId }) },
    material: { findFirst: jest.fn().mockResolvedValue({ code: 'A200' }) },
    batch: { findFirst: jest.fn().mockResolvedValue(null) },
    projectSite: { findFirst: jest.fn().mockResolvedValue(null) },
    inventoryTransaction: {
      findMany: jest.fn().mockResolvedValue(existingRows),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    stockBalance: { upsert: jest.fn().mockResolvedValue({}) },
  };
  const tx = { ...client } as any;
  const service = new InventoryCoreService();
  return { service, client, tx };
}

const lines = [
  {
    lineKey: 'line-1',
    materialId: 'A200',
    lotId: null,
    quantity: '10.000',
  },
];

describe('InventoryCoreService.post — idempotency theo CHIỀU giao dịch (V2.13)', () => {
  it('lọc bản ghi idempotency theo transactionType (chiều)', async () => {
    const { service, client, tx } = makeService([]);

    await service.postInbound({ context: tx } as any, {
      sourceType: 'STOCKTAKE_ADJUSTMENT',
      sourceId,
      warehouseId,
      lines,
      transactionDate: new Date('2026-12-06T10:00:00Z'),
      performedById: accountId,
    });

    const call = (client.inventoryTransaction.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where).toEqual({
      sourceType: 'STOCKTAKE_ADJUSTMENT',
      sourceId,
      transactionType: 'IN',
    });
  });

  it('chiều OUT cũng lọc theo transactionType = OUT', async () => {
    const { service, client, tx } = makeService([]);

    await service.postOutbound({ context: tx } as any, {
      sourceType: 'STOCKTAKE_ADJUSTMENT',
      sourceId,
      warehouseId,
      lines,
      transactionDate: new Date('2026-12-06T10:00:00Z'),
      performedById: accountId,
    });

    const call = (client.inventoryTransaction.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where.transactionType).toBe('OUT');
  });

  it('KHÔNG lấy bản ghi của chiều NGƯỢC lại -> không 409 nhầm', async () => {
    // Mô phỏng truy vấn DB: chỉ trả về dòng cùng chiều.
    const inRows = [
      {
        sourceLineKey: 'line-up-1',
        transactionType: 'IN',
        warehouseId,
        materialCode: 'X7',
        batchId: null,
        projectId: null,
        quantity: new Prisma.Decimal('929'),
        unitPrice: null,
        totalAmount: null,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      },
    ];
    const { service, client, tx } = makeService(inRows);
    (client.inventoryTransaction.findMany as jest.Mock).mockImplementation(
      async (args: any) =>
        inRows.filter((r) => r.transactionType === args.where.transactionType),
    );

    // Chiều OUT không thấy dòng IN -> ghi được, KHÔNG ném 409.
    await expect(
      service.postOutbound({ context: tx } as any, {
        sourceType: 'STOCKTAKE_ADJUSTMENT',
        sourceId,
        warehouseId,
        lines,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      }),
    ).resolves.toBeUndefined();

    expect(client.inventoryTransaction.createMany).toHaveBeenCalledTimes(1);
  });

  it('vẫn ném 409 khi ghi lại CÙNG chiều với dữ liệu khác (idempotency giữ nguyên)', async () => {
    const inRows = [
      {
        sourceLineKey: 'line-1',
        transactionType: 'IN',
        warehouseId,
        materialCode: 'A200',
        batchId: null,
        projectId: null,
        quantity: new Prisma.Decimal('999'),
        unitPrice: null,
        totalAmount: null,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      },
    ];
    const { service, client, tx } = makeService(inRows);
    (client.inventoryTransaction.findMany as jest.Mock).mockImplementation(
      async (args: any) =>
        inRows.filter((r) => r.transactionType === args.where.transactionType),
    );

    await expect(
      service.postInbound({ context: tx } as any, {
        sourceType: 'STOCKTAKE_ADJUSTMENT',
        sourceId,
        warehouseId,
        lines,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'INVENTORY_SOURCE_ALREADY_POSTED',
      }),
    });
  });

  it('ghi lại CÙNG chiều với dữ liệu GIỐNG -> idempotent, không ném lỗi', async () => {
    const same = [
      {
        sourceLineKey: 'line-1',
        transactionType: 'IN',
        warehouseId,
        materialCode: 'A200',
        batchId: null,
        projectId: null,
        quantity: new Prisma.Decimal('10'),
        unitPrice: null,
        totalAmount: null,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      },
    ];
    const { service, client, tx } = makeService(same);
    (client.inventoryTransaction.findMany as jest.Mock).mockImplementation(
      async (args: any) =>
        same.filter((r) => r.transactionType === args.where.transactionType),
    );

    await expect(
      service.postInbound({ context: tx } as any, {
        sourceType: 'STOCKTAKE_ADJUSTMENT',
        sourceId,
        warehouseId,
        lines,
        transactionDate: new Date('2026-12-06T10:00:00Z'),
        performedById: accountId,
      }),
    ).resolves.toBeUndefined();

    // Không ghi thêm bản ghi (đã có rồi) -> không gọi createMany.
    expect(client.inventoryTransaction.createMany).not.toHaveBeenCalled();
  });
});
