import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { InventoryCoreService } from '../src/modules/inventory-core';
import type { InventoryPostingInput } from '../src/modules/inventory-core/interfaces/inventory-posting.interface';
import { assertSafeTestDatabaseUrl } from '../src/common/test-database-guard';

describe('Inventory Core advisory lock with real PostgreSQL', () => {
  let db: PrismaClient;
  const core = new InventoryCoreService();
  let warehouseId: string;
  let materialCode: string;
  let actorId: string;
  let key: string;
  const date = new Date('2026-11-09T00:00:00Z');

  beforeAll(async () => {
    const url = assertSafeTestDatabaseUrl(
      process.env.INVENTORY_CORE_TEST_DATABASE_URL ||
        process.env.INVENTORY_QUERY_TEST_DATABASE_URL,
      'INVENTORY_CORE_TEST_DATABASE_URL (hoặc INVENTORY_QUERY_TEST_DATABASE_URL)',
    );
    if (process.env.NODE_ENV !== 'test')
      throw new Error('NODE_ENV=test is required for integration tests');
    db = new PrismaClient({ datasources: { db: { url } } });
    actorId = (
      await db.account.findFirstOrThrow({ where: { status: 'ACTIVE' } })
    ).id;
  });
  beforeEach(async () => {
    key = 'CORE_LOCK_' + randomUUID().replace(/-/g, '').slice(0, 16);
    materialCode = key;
    warehouseId = (
      await db.warehouse.create({
        data: {
          warehouseCode: key,
          warehouseName: 'Fictional Core lock test warehouse',
          warehouseType: 'NORMAL',
        },
      })
    ).id;
    await db.material.create({
      data: {
        code: materialCode,
        name: 'Fictional Core lock test material',
        category: 'TEST',
        unit: 'piece',
      },
    });
    await db.$transaction(
      (tx) =>
        core.postInbound(
          { context: tx },
          { ...input('opening', '100.000'), sourceType: 'GOODS_RECEIPT' },
        ),
      { timeout: 30_000, maxWait: 30_000 },
    );
  });
  afterEach(async () => {
    if (!db || !warehouseId) return;
    await db.inventoryTransaction.deleteMany({ where: { warehouseId } });
    await db.inventory.deleteMany({ where: { warehouseId } });
    await db.warehouse.delete({ where: { id: warehouseId } });
    await db.material.delete({ where: { code: materialCode } });
  });
  afterAll(async () => {
    if (db) await db.$disconnect();
  });

  const input = (source: string, quantity: string): InventoryPostingInput => ({
    sourceType: 'OUTBOUND_VOUCHER',
    sourceId: key + '_' + source,
    warehouseId,
    performedById: actorId,
    transactionDate: date,
    lines: [{ lineKey: '1', materialId: materialCode, quantity }],
  });
  const post = (source: string, quantity: string) =>
    db.$transaction(
      (tx) => core.postOutbound({ context: tx }, input(source, quantity)),
      // Timeout mac dinh cua Prisma la 5s. Test nay mo HAI transaction song
      // song: transaction thu hai phai CHO advisory lock cua transaction dau
      // (pg_advisory_xact_lock) nen thuong vuot 5s va Prisma nem loi
      // "Unable to start a transaction in the given time" — bien test thanh
      // do loi moi truong, khong phai loi nghiep vu. Tang timeout de do dung
      // thoi gian cho lock (van giu nguyen hanh vi serialize).
      { timeout: 30_000, maxWait: 30_000 },
    );
  const balance = () =>
    db.$transaction(
      (tx) =>
        core.getBalance(
          { context: tx },
          { warehouseId, materialId: materialCode },
        ),
      // Doc sau khi cac transaction da xong nen can cho it thoi gian hon
      // nhung van phai du de khong gap "Unable to start a transaction".
      { timeout: 30_000, maxWait: 30_000 },
    );
  const movements = (source: string) =>
    db.inventoryTransaction.count({ where: { sourceId: key + '_' + source } });

  it('posts with the void-returning advisory lock and replays without a second deduction', async () => {
    await post('issue', '10.000');
    await post('issue', '10.000');
    expect(await balance()).toBe('90.000');
    expect(await movements('issue')).toBe(1);
  });
  it('rolls back movement and balance with the caller transaction', async () => {
    await expect(
      db.$transaction(
        async (tx) => {
          await core.postOutbound({ context: tx }, input('rollback', '5.000'));
          throw new Error('TEST_CALLER_ROLLBACK');
        },
        { timeout: 30_000, maxWait: 30_000 },
      ),
    ).rejects.toThrow('TEST_CALLER_ROLLBACK');
    expect(await balance()).toBe('100.000');
    expect(await movements('rollback')).toBe(0);
  });
  it('rejects insufficient stock without a partial posting', async () => {
    await expect(post('insufficient', '101.000')).rejects.toMatchObject({
      response: { code: 'INSUFFICIENT_STOCK' },
    });
    expect(await balance()).toBe('100.000');
    expect(await movements('insufficient')).toBe(0);
  });
  it('serializes duplicate concurrent requests for the same source', async () => {
    await Promise.all([
      post('duplicate', '10.000'),
      post('duplicate', '10.000'),
    ]);
    expect(await balance()).toBe('90.000');
    expect(await movements('duplicate')).toBe(1);
  });
  it('allows only available quantity when different sources compete for stock', async () => {
    const results = await Promise.allSettled([
      post('race1', '60.000'),
      post('race2', '60.000'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({
      response: { code: 'INSUFFICIENT_STOCK' },
    });
    expect(await balance()).toBe('40.000');
  });
  it('preserves the return posting contract', async () => {
    await db.$transaction(
      (tx) =>
        core.postReturn(
          { context: tx },
          { ...input('return', '5.000'), sourceType: 'MATERIAL_RETURN' },
        ),
      { timeout: 30_000, maxWait: 30_000 },
    );
    expect(await balance()).toBe('105.000');
    expect(await movements('return')).toBe(1);
  });
});
