import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../src/common/current-user.decorator';
import { PrismaService } from '../src/common/prisma.service';
import { InventoryCoreService } from '../src/modules/inventory-core';
import {
  INBOUND_RECEIPT_TYPES,
  type CreateInboundVoucherDto,
} from '../src/modules/inbound-voucher/inbound-voucher.dto';
import { InboundVoucherService } from '../src/modules/inbound-voucher/inbound-voucher.service';
import { InboundCatalogAdapter } from '../src/modules/inbound-voucher/prisma-catalog.adapter';
import { PrismaInboundRepositoryAdapter } from '../src/modules/inbound-voucher/prisma-inbound-repository.adapter';

describe('Inbound receipt source round-trip with PostgreSQL', () => {
  let db: PrismaClient;
  let service: InboundVoucherService;
  let actor: AuthUser;
  let roleId: string;
  let supplierId: string;
  let materialCode: string;
  let batchId: string;
  const warehouseIds: string[] = [];
  const warehouseCodes: string[] = [];

  beforeAll(async () => {
    const url = process.env.INBOUND_TEST_DATABASE_URL || process.env.INVENTORY_QUERY_TEST_DATABASE_URL;
    if (process.env.NODE_ENV !== 'test' || !url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('Explicit dedicated inbound or inventory query test database ending in _test required');
    }
    db = new PrismaClient({ datasources: { db: { url } } });
    const key = 'IN_TYPE_' + randomUUID().replace(/-/g, '').slice(0, 12);
    roleId = (await db.role.create({ data: { code: key, name: 'Fictional inbound test role' } })).id;
    const account = await db.account.create({ data: {
      username: key.toLowerCase(), fullName: 'Fictional inbound tester',
      passwordHash: 'not-a-login-password', roleId, mustChangePassword: false,
    } });
    actor = {
      id: account.id, username: account.username, fullName: account.fullName,
      role: key, partnerId: null, permissions: ['inbound:manage', 'journal:view'],
      mustChangePassword: false,
    };
    supplierId = (await db.supplier.create({ data: { code: key, name: 'Fictional supplier' } })).id;
    materialCode = key;
    await db.material.create({ data: { code: materialCode, name: 'Fictional material', category: 'TEST', unit: 'piece' } });
    batchId = (await db.batch.create({ data: { materialCode, supplierId, batchCode: key } })).id;
    for (const suffix of ['A', 'B']) {
      const warehouse = await db.warehouse.create({ data: {
        warehouseCode: key + suffix, warehouseName: 'Fictional warehouse ' + suffix,
        warehouseType: 'NORMAL',
      } });
      warehouseIds.push(warehouse.id);
      warehouseCodes.push(warehouse.warehouseCode);
    }
    const repository = new PrismaInboundRepositoryAdapter(db as unknown as PrismaService, new InboundCatalogAdapter());
    service = new InboundVoucherService(new InventoryCoreService(), repository);
  });

  afterAll(async () => {
    if (!db) return;
    try {
      if (actor) {
        const receipts = await db.goodsReceiptNote.findMany({ where: { createdById: actor.id }, select: { id: true } });
        await db.auditLog.deleteMany({ where: { entity: 'inbound-voucher', entityId: { in: receipts.map(row => row.id) } } });
        await db.goodsReceiptNote.deleteMany({ where: { createdById: actor.id } });
      }
      if (batchId) await db.batch.delete({ where: { id: batchId } });
      if (materialCode) await db.material.delete({ where: { code: materialCode } });
      if (supplierId) await db.supplier.delete({ where: { id: supplierId } });
      if (warehouseIds.length) await db.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
      if (actor) await db.account.delete({ where: { id: actor.id } });
      if (roleId) await db.role.delete({ where: { id: roleId } });
    } finally {
      await db.$disconnect();
    }
  });

  const input = (warehouse = 0): CreateInboundVoucherDto => ({
    warehouseId: warehouseCodes[warehouse], supplierId, receivedDate: '2026-11-27',
    lines: [{ materialId: materialCode, lotId: batchId, quantity: '999999999999.125', unitPrice: '0' }],
  });

  it.each(INBOUND_RECEIPT_TYPES)('preserves %s through create, detail, list and database storage', async receiptType => {
    const warehouse = INBOUND_RECEIPT_TYPES.indexOf(receiptType) % 2;
    const created = await service.create(actor, { ...input(warehouse), receiptType });
    const detail = await service.get(actor, created.id);
    const page = await service.list(actor, { page: 1, pageSize: 100 });
    for (const result of [created, detail, page.items.find(row => row.id === created.id)]) {
      expect(result).toMatchObject({ receiptType, warehouseCode: warehouseCodes[warehouse], receivedDate: '2026-11-27', status: 'DRAFT',
        lines: [{ materialId: materialCode, lotId: batchId, quantity: '999999999999.125' }],
      });
    }
    const stored = await db.goodsReceiptNote.findUniqueOrThrow({ where: { id: created.id }, include: { details: true } });
    expect(stored.receiptType).toBe(receiptType);
    expect(stored.warehouseId).toBe(warehouseIds[warehouse]);
    expect(stored.details[0].quantity.toFixed(3)).toBe('999999999999.125');
    expect(await db.inventoryTransaction.count({ where: { receiptId: created.id } })).toBe(0);
  });

  it('updates the selected type and warehouse on a draft without losing the lot or quantity', async () => {
    const created = await service.create(actor, { ...input(), receiptType: 'production' });
    const updated = await service.update(actor, created.id, { ...input(1), receiptType: 'return', version: created.version });
    expect(updated).toMatchObject({ receiptType: 'return', warehouseCode: warehouseCodes[1], version: 2,
      lines: [{ materialId: materialCode, lotId: batchId, quantity: '999999999999.125' }],
    });
    expect((await db.goodsReceiptNote.findUniqueOrThrow({ where: { id: created.id } })).receiptType).toBe('return');
  });

  it('keeps the stored type when an older client omits it during update', async () => {
    const created = await service.create(actor, { ...input(), receiptType: 'recovered' });
    const updated = await service.update(actor, created.id, { ...input(), version: created.version });
    expect(updated.receiptType).toBe('recovered');
    expect((await service.get(actor, created.id)).receiptType).toBe('recovered');
  });

  it('keeps an unspecified historical type null instead of inventing a purchase', async () => {
    const created = await service.create(actor, input());
    expect(created).not.toHaveProperty('receiptType');
    expect(await service.get(actor, created.id)).not.toHaveProperty('receiptType');
    expect((await db.goodsReceiptNote.findUniqueOrThrow({ where: { id: created.id } })).receiptType).toBeNull();
  });

  it('rejects unknown types at database level and leaves the original type intact', async () => {
    const created = await service.create(actor, { ...input(), receiptType: 'production' });
    await expect(db.$executeRaw(Prisma.sql`UPDATE goods_receipt_notes SET receipt_type = 'unsupported' WHERE id = ${created.id}`)).rejects.toThrow();
    expect((await service.get(actor, created.id)).receiptType).toBe('production');
  });
});