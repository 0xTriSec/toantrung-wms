import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';
import { InboundVoucherController } from '../src/modules/inbound-voucher/inbound-voucher.controller';
import { StockReportController } from '../src/modules/stock-report/stock-report.controller';
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../src/common/current-user.decorator';
import { PrismaService } from '../src/common/prisma.service';
import { InventoryCoreService } from '../src/modules/inventory-core';
import type { CreateInboundVoucherDto } from '../src/modules/inbound-voucher/inbound-voucher.dto';
import { InboundVoucherService } from '../src/modules/inbound-voucher/inbound-voucher.service';
import { InboundCatalogAdapter } from '../src/modules/inbound-voucher/prisma-catalog.adapter';
import { PrismaInboundRepositoryAdapter } from '../src/modules/inbound-voucher/prisma-inbound-repository.adapter';
import { InventoryQueryService } from '../src/modules/inventory-journal/inventory-query.service';
import {
  PrismaInventoryQuerySource,
  type InventoryReadPolicy,
} from '../src/modules/inventory-journal/prisma-inventory-query.source';

const policy: InventoryReadPolicy = {
  directions: { IN: 'IN', OUT: 'OUT', REVERSE_IN: 'OUT' },
  stockTypes: { NORMAL: 'MATERIAL' },
  timestampStorage: 'UTC', postedLedgerOnly: true, openingEntriesInLedger: true,
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// Uses real Inbound/Core/PostgreSQL and the unchanged source used by stock-reports.
// It does not exercise HTTP authentication or create fixtures in the application DB.
describe('Inbound posting and report-source reconciliation with PostgreSQL', () => {
  jest.setTimeout(30000);
  let db: PrismaClient;
  let service: InboundVoucherService;
  let source: PrismaInventoryQuerySource;
  let query: InventoryQueryService;
  let actor: AuthUser;
  let warehouseActor: AuthUser;
  let roleId: string;
  let warehouseIds: string[];
  let warehouseCodes: string[];
  let supplierId: string;
  let materialCode: string;
  let batchIds: string[];
  let batchCodes: string[];
  let projectId: string;
  const core = new InventoryCoreService();

  beforeAll(async () => {
    const url = process.env.INBOUND_TEST_DATABASE_URL || process.env.INVENTORY_QUERY_TEST_DATABASE_URL;
    if (process.env.NODE_ENV !== 'test' || !url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('Explicit dedicated inbound or inventory query database ending in _test required');
    }
    db = new PrismaClient({ datasources: { db: { url } } });
    const key = 'IN_POST_' + randomUUID().replace(/-/g, '').slice(0, 12);
    roleId = (await db.role.create({ data: { code: key, name: 'Fictional inbound posting tester' } })).id;
    const account = await db.account.create({ data: {
      username: key.toLowerCase(), fullName: 'Fictional inbound posting tester',
      passwordHash: 'not-a-login-password', roleId, mustChangePassword: false,
    } });
    actor = { id: account.id, username: account.username, fullName: account.fullName,
      role: key, partnerId: null, permissions: ['inbound:manage', 'journal:view', 'journal:cancel'], mustChangePassword: false };
    warehouseActor = { ...actor, permissions: ['inbound:manage', 'journal:view'] };
    const repository = new PrismaInboundRepositoryAdapter(db as unknown as PrismaService, new InboundCatalogAdapter());
    service = new InboundVoucherService(core, repository);
    source = new PrismaInventoryQuerySource(db as unknown as PrismaService, policy);
    query = new InventoryQueryService(source);
  });

  beforeEach(async () => {
    warehouseIds = []; warehouseCodes = []; batchIds = []; batchCodes = [];
    const key = 'IP_' + randomUUID().replace(/-/g, '').slice(0, 16);
    supplierId = (await db.supplier.create({ data: { code: key, name: 'Fictional supplier' } })).id;
    materialCode = key;
    await db.material.create({ data: { code: materialCode, name: 'Fictional material', category: 'TEST', unit: 'piece' } });
    projectId = (await db.projectSite.create({ data: { code: key, name: 'Fictional project' } })).id;
    for (const suffix of ['A', 'B']) {
      const warehouse = await db.warehouse.create({ data: { warehouseCode: key + suffix, warehouseName: 'Fictional warehouse ' + suffix, warehouseType: 'NORMAL' } });
      warehouseIds.push(warehouse.id); warehouseCodes.push(warehouse.warehouseCode);
      const batch = await db.batch.create({ data: { batchCode: key + suffix, materialCode, supplierId } });
      batchIds.push(batch.id); batchCodes.push(batch.batchCode!);
    }
  });

  afterEach(async () => {
    if (!db || !actor) return;
    const receipts = await db.goodsReceiptNote.findMany({ where: { createdById: actor.id }, select: { id: true } });
    await db.auditLog.deleteMany({ where: { entity: 'inbound-voucher', entityId: { in: receipts.map(row => row.id) } } });
    if (warehouseIds?.length) {
      await db.inventoryTransaction.deleteMany({ where: { warehouseId: { in: warehouseIds } } });
      await db.inventory.deleteMany({ where: { warehouseId: { in: warehouseIds } } });
    }
    await db.goodsReceiptNote.deleteMany({ where: { createdById: actor.id } });
    if (batchIds?.length) await db.batch.deleteMany({ where: { id: { in: batchIds } } });
    if (materialCode) await db.material.deleteMany({ where: { code: materialCode } });
    if (supplierId) await db.supplier.deleteMany({ where: { id: supplierId } });
    if (projectId) await db.projectSite.deleteMany({ where: { id: projectId } });
    if (warehouseIds?.length) await db.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      if (actor) await db.account.delete({ where: { id: actor.id } });
      if (roleId) await db.role.delete({ where: { id: roleId } });
    } finally { await db.$disconnect(); }
  });

  const input = (overrides: Partial<CreateInboundVoucherDto> = {}): CreateInboundVoucherDto => ({
    warehouseId: warehouseCodes[0], supplierId, projectId, receivedDate: '2020-01-15',
    lines: [{ materialId: materialCode, lotId: batchIds[0], quantity: '10.125' }], ...overrides,
  });
  const create = (overrides: Partial<CreateInboundVoucherDto> = {}) => service.create(actor, input(overrides));
  const confirm = async (id: string) => service.confirm(actor, id, { version: (await service.get(actor, id)).version });
  const cancel = async (id: string) => service.cancel(actor, id, { version: (await service.get(actor, id)).version, cancelReason: 'Cancel fictional test receipt' });
  const movements = (id: string) => db.inventoryTransaction.findMany({ where: { receiptId: id }, orderBy: { sourceLineKey: 'asc' } });
  const balance = async (warehouse = 0, lot = 0) => {
    const value = await db.inventory.findUnique({ where: { warehouseId_materialCode_batchKey: { warehouseId: warehouseIds[warehouse], materialCode, batchKey: batchIds[lot] } } });
    return (value?.closingStock ?? new Prisma.Decimal(0)).toFixed(3);
  };
  const scope = (warehouse = 0, lot?: number) => ({ warehouseCode: warehouseCodes[warehouse], materialCode, ...(lot === undefined ? {} : { lotCode: batchCodes[lot] }) });
  const report = (from = '2020-01-01', to = today(), warehouse = 0, lot?: number) => query.report({ ...scope(warehouse, lot), from, to, page: 1, pageSize: 100 });

  it('does not post DRAFT, ORDERED or DELIVERING receipts', async () => {
    let receipt = await create();
    for (const status of ['DRAFT', 'ORDERED', 'DELIVERING'] as const) {
      if (status !== 'DRAFT') receipt = await service.transition(actor, receipt.id, { version: receipt.version, status });
      expect(receipt.status).toBe(status);
      expect(await movements(receipt.id)).toHaveLength(0);
      expect(await balance()).toBe('0.000');
      expect((await report()).total).toBe(0);
    }
    const posted = await confirm(receipt.id);
    expect(posted.status).toBe('CONFIRMED');
    expect(await balance()).toBe('10.125');
  });

  it('rejects confirmation from ORDERED without writing a movement', async () => {
    const created = await create();
    const ordered = await service.transition(actor, created.id, { version: created.version, status: 'ORDERED' });
    await expect(service.confirm(actor, created.id, { version: ordered.version })).rejects.toMatchObject({ status: 409 });
    expect(await movements(created.id)).toHaveLength(0);
    expect(await balance()).toBe('0.000');
  });

  it('posts exact business date, warehouse, material, batch and high-precision Decimal once', async () => {
    const receipt = await create({ warehouseId: warehouseCodes[1], receivedDate: '2020-01-31',
      lines: [{ materialId: materialCode, lotId: batchIds[1], quantity: '999999999999.125' }] });
    await confirm(receipt.id);
    const rows = await movements(receipt.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sourceType: 'INBOUND_VOUCHER', sourceId: receipt.id, receiptId: receipt.id,
      transactionType: 'IN', warehouseId: warehouseIds[1], materialCode, batchId: batchIds[1], projectId, performedById: actor.id });
    expect(rows[0].transactionDate.toISOString()).toBe('2020-01-31T00:00:00.000Z');
    expect(rows[0].quantity.toFixed(3)).toBe('999999999999.125');
    expect(await balance(1, 1)).toBe('999999999999.125');
    const snapshot = await source.read(scope(1, 1), '2020-01-31');
    expect(snapshot.movements.filter(row => row.sourceId === receipt.id)).toHaveLength(1);
    expect(snapshot.movements[0]).toMatchObject({ documentDate: '2020-01-31', direction: 'IN', materialCode, lotCode: batchCodes[1], warehouseCode: warehouseCodes[1] });
    expect(new Prisma.Decimal(snapshot.movements[0].quantity).toFixed(3)).toBe('999999999999.125');
    expect((await report('2020-01-31', '2020-01-31', 1, 1)).items[0]).toMatchObject({ opening: '0', inbound: '999999999999.125', closing: '999999999999.125' });
  });

  it('keeps one original movement per source line for multiple lots and both warehouses', async () => {
    const first = await create({ lines: [
      { materialId: materialCode, lotId: batchIds[0], quantity: '10.125' },
      { materialId: materialCode, lotId: batchIds[1], quantity: '20.250' },
    ] });
    const second = await create({ warehouseId: warehouseCodes[1], lines: [{ materialId: materialCode, lotId: batchIds[0], quantity: '7.500' }] });
    await confirm(first.id); await confirm(second.id);
    const firstRows = await movements(first.id);
    expect(firstRows).toHaveLength(2);
    expect(new Set(firstRows.map(row => row.sourceLineKey)).size).toBe(2);
    const snapshot = await source.read({ materialCode }, today());
    expect(snapshot.movements.filter(row => row.sourceId === first.id)).toHaveLength(2);
    expect(snapshot.movements.filter(row => row.sourceId === second.id)).toHaveLength(1);
    expect(new Set(snapshot.movements.map(row => row.id)).size).toBe(3);
    expect((await report()).items).toHaveLength(2);
    expect((await report('2020-01-01', today(), 1)).items[0].closing).toBe('7.5');
  });

  it('keeps movement counts and stock unchanged when confirmation is retried', async () => {
    const receipt = await create();
    await service.confirm(actor, receipt.id, { version: receipt.version });
    await service.confirm(actor, receipt.id, { version: receipt.version });
    expect(await movements(receipt.id)).toHaveLength(1);
    expect(await balance()).toBe('10.125');
    expect((await report()).items[0].inbound).toBe('10.125');
  });

  it('does not double-post two concurrent confirmations and accepts a later retry', async () => {
    const receipt = await create();
    const results = await Promise.allSettled([
      service.confirm(actor, receipt.id, { version: receipt.version }),
      service.confirm(actor, receipt.id, { version: receipt.version }),
    ]);
    expect(results.some(result => result.status === 'fulfilled')).toBe(true);
    for (const result of results) if (result.status === 'rejected') expect(result.reason).toMatchObject({ status: 409 });
    await confirm(receipt.id);
    expect(await movements(receipt.id)).toHaveLength(1);
    expect(await balance()).toBe('10.125');
  });

  it('blocks editing a posted receipt without changing movements or the stored quantity', async () => {
    const receipt = await create(); const posted = await confirm(receipt.id);
    await expect(service.update(actor, receipt.id, { ...input({ lines: [{ materialId: materialCode, lotId: batchIds[0], quantity: '99.000' }] }), version: posted.version })).rejects.toMatchObject({ status: 409 });
    expect(await movements(receipt.id)).toHaveLength(1);
    expect((await service.get(actor, receipt.id)).lines[0].quantity).toBe('10.125');
    expect(await balance()).toBe('10.125');
  });

  it('rejects editing a legacy draft that already has inventory postings', async () => {
    const receipt = await create();
    await db.$transaction(tx => core.postInbound({ context: tx }, {
      sourceType: 'INBOUND_VOUCHER', sourceId: receipt.id, warehouseId: warehouseIds[0],
      performedById: actor.id, projectId, transactionDate: receipt.receivedDate,
      lines: [{ materialId: materialCode, lotId: batchIds[0], quantity: '10.125' }],
    }));
    await expect(service.update(actor, receipt.id, {
      ...input({ receivedDate: '2020-01-16', lines: [{ materialId: materialCode, lotId: batchIds[1], quantity: '99.000' }] }),
      version: receipt.version,
    })).rejects.toMatchObject({ status: 409 });
    const unchanged = await service.get(actor, receipt.id);
    expect(unchanged.receivedDate).toBe('2020-01-15');
    expect(unchanged.lines[0]).toMatchObject({ lotId: batchIds[0], quantity: '10.125' });
    expect(await movements(receipt.id)).toHaveLength(1);
    expect(await balance()).toBe('10.125');
  });
  it('cancels a draft without posting and reverses a confirmed receipt only once', async () => {
    const draft = await create();
    await service.cancel(warehouseActor, draft.id, { version: draft.version, cancelReason: 'Cancel fictional draft' });
    expect(await movements(draft.id)).toHaveLength(0);
    const receipt = await create(); await confirm(receipt.id);
    await cancel(receipt.id); await cancel(receipt.id);
    const rows = await movements(receipt.id);
    expect(rows.filter(row => row.transactionType === 'IN')).toHaveLength(1);
    expect(rows.filter(row => row.transactionType === 'REVERSE_IN')).toHaveLength(1);
    expect(await balance()).toBe('0.000');
    expect((await report()).items[0]).toMatchObject({ inbound: '10.125', outbound: '10.125', closing: '0' });
  });

  it('preserves original-period history when cancellation occurs in a later period', async () => {
    const receipt = await create(); await confirm(receipt.id); await cancel(receipt.id);
    expect((await report('2020-01-01', '2020-01-31')).items[0]).toMatchObject({ opening: '0', inbound: '10.125', outbound: '0', closing: '10.125' });
    expect((await report(today(), today())).items[0]).toMatchObject({ opening: '10.125', inbound: '0', outbound: '10.125', closing: '0' });
  });

  it('includes transactions before the period in opening and both boundary days in inbound', async () => {
    for (const [date, quantity] of [['2020-01-14', '2.125'], ['2020-01-15', '3.250'], ['2020-01-16', '4.500'], ['2020-01-17', '9.000']]) {
      const receipt = await create({ receivedDate: date, lines: [{ materialId: materialCode, lotId: batchIds[0], quantity }] });
      await confirm(receipt.id);
    }
    const result = await report('2020-01-15', '2020-01-16');
    expect(result.items[0]).toMatchObject({ opening: '2.125', inbound: '7.75', outbound: '0', closing: '9.875' });
  });

  it('rolls back every reversal when a later receipt line has insufficient remaining stock', async () => {
    const receipt = await create({ lines: [
      { materialId: materialCode, lotId: batchIds[0], quantity: '10.125' },
      { materialId: materialCode, lotId: batchIds[1], quantity: '20.250' },
    ] });
    await confirm(receipt.id);
    const originals = await movements(receipt.id);
    const consumed = originals[1];
    await db.$transaction(tx => core.postOutbound({ context: tx }, { sourceType: 'OUTBOUND_VOUCHER', sourceId: 'TEST_OUT_' + randomUUID(),
      warehouseId: warehouseIds[0], transactionDate: '2020-01-16', performedById: actor.id,
      lines: [{ materialId: materialCode, lotId: consumed.batchId, quantity: '1.000' }],
    }));
    const before = [await balance(0, 0), await balance(0, 1)];
    await expect(cancel(receipt.id)).rejects.toMatchObject({ status: 409, response: { code: 'INSUFFICIENT_STOCK' } });
    expect((await service.get(actor, receipt.id)).status).toBe('CONFIRMED');
    expect((await movements(receipt.id)).filter(row => row.transactionType === 'REVERSE_IN')).toHaveLength(0);
    expect([await balance(0, 0), await balance(0, 1)]).toEqual(before);
  });

  it('does not report confirmation success when an audit SQL error aborts its transaction', async () => {
    const receipt = await create();
    const trigger = 'in_audit_' + randomUUID().replace(/-/g, '');
    await db.$executeRawUnsafe(`CREATE FUNCTION "${trigger}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_id = '${receipt.id}' AND NEW.action = 'INBOUND_CONFIRM' THEN RAISE EXCEPTION 'TEST_INBOUND_AUDIT_FAILURE'; END IF; RETURN NEW; END $$`);
    try {
      await db.$executeRawUnsafe(`CREATE TRIGGER "${trigger}" BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`);
      await expect(confirm(receipt.id)).rejects.toBeDefined();
      expect((await service.get(actor, receipt.id)).status).toBe('DRAFT');
      expect(await movements(receipt.id)).toHaveLength(0);
      expect(await balance()).toBe('0.000');
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${trigger}" ON audit_logs`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${trigger}"()`);
    }
  });

  it('does not mark a partially reversed legacy receipt cancelled while leaving another line in stock', async () => {
    const receipt = await create({ lines: [
      { materialId: materialCode, lotId: batchIds[0], quantity: '10.125' },
      { materialId: materialCode, lotId: batchIds[1], quantity: '20.250' },
    ] });
    await confirm(receipt.id);
    const first = (await movements(receipt.id))[0];
    await db.$transaction(async tx => {
      await tx.inventoryTransaction.create({ data: { sourceType: first.sourceType, sourceId: first.sourceId,
        sourceLineKey: 'REVERSAL-' + first.sourceLineKey, receiptId: receipt.id, transactionType: 'REVERSE_IN',
        warehouseId: first.warehouseId, materialCode: first.materialCode, batchId: first.batchId,
        projectId: first.projectId, quantity: first.quantity, transactionDate: new Date(), performedById: actor.id } });
      await tx.inventory.update({ where: { warehouseId_materialCode_batchKey: { warehouseId: first.warehouseId, materialCode: first.materialCode, batchKey: first.batchId ?? '' } },
        data: { totalExported: { increment: first.quantity }, closingStock: { decrement: first.quantity } } });
    });
    try { await cancel(receipt.id); }
    catch (error) {
      // A strict integrity rejection is also safe: no false cancelled status or new deduction.
      expect(error).toMatchObject({ status: 409 });
      expect((await service.get(actor, receipt.id)).status).toBe('CONFIRMED');
      expect((await movements(receipt.id)).filter(row => row.transactionType === 'REVERSE_IN')).toHaveLength(1);
      return;
    }
    expect((await service.get(actor, receipt.id)).status).toBe('CANCELLED');
    const rows = await movements(receipt.id);
    expect(rows.filter(row => row.transactionType === 'REVERSE_IN')).toHaveLength(2);
    expect(new Set(rows.map(row => row.sourceLineKey)).size).toBe(4);
    expect(await balance(0, 0)).toBe('0.000'); expect(await balance(0, 1)).toBe('0.000');
  });

  it.each(['wrong-quantity', 'unknown-line'])('rejects a mismatched prior reversal (%s) instead of silently accepting cancellation', async mismatch => {
    const receipt = await create(); await confirm(receipt.id);
    const original = (await movements(receipt.id))[0];
    await db.$transaction(async tx => {
      await tx.inventoryTransaction.create({ data: {
        sourceType: original.sourceType, sourceId: original.sourceId,
        sourceLineKey: mismatch === 'unknown-line' ? 'REVERSAL-missing' : 'REVERSAL-' + original.sourceLineKey, receiptId: receipt.id,
        transactionType: 'REVERSE_IN', warehouseId: original.warehouseId,
        materialCode: original.materialCode, batchId: original.batchId, projectId: original.projectId,
        quantity: new Prisma.Decimal('1.000'), transactionDate: new Date(), performedById: actor.id,
      } });
      await tx.inventory.update({ where: { warehouseId_materialCode_batchKey: {
        warehouseId: original.warehouseId, materialCode: original.materialCode, batchKey: original.batchId ?? '',
      } }, data: { totalExported: { increment: '1.000' }, closingStock: { decrement: '1.000' } } });
    });
    // Other receipts can provide enough stock to hide a second, incorrect deduction.
    if (mismatch === 'unknown-line') {
      const other = await create();
      await confirm(other.id);
    }
    const stockBeforeCancel = mismatch === 'unknown-line' ? '19.250' : '9.125';
    await expect(cancel(receipt.id)).rejects.toMatchObject({ status: 409, response: { code: 'INBOUND_REVERSAL_MISMATCH' } });
    expect((await service.get(actor, receipt.id)).status).toBe('CONFIRMED');
    expect(await movements(receipt.id)).toHaveLength(2);
    expect(await balance()).toBe(stockBeforeCancel);
  });
  it('exposes the confirmed receipt exactly once through HTTP and stock-reports after a retry', async () => {
    const module = await Test.createTestingModule({
      controllers: [InboundVoucherController, StockReportController],
      providers: [
        { provide: InboundVoucherService, useValue: service },
        { provide: InventoryQueryService, useValue: query },
      ],
    }).compile();
    const app = module.createNestApplication();
    // Supply this suite's fixture actor; JWT and permission guards are outside this test.
    app.use((req: { user?: AuthUser }, _res: unknown, next: () => void) => {
      req.user = actor;
      next();
    });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    try {
      await app.init();
      const http = request(app.getHttpServer());
      const created = await http.post('/api/v1/inbound-vouchers').send(input()).expect(201);
      expect(created.body.status).toBe('DRAFT');
      expect(await movements(created.body.id)).toHaveLength(0);
      const endpoint = '/api/v1/inbound-vouchers/' + created.body.id;
      const payload = { version: created.body.version };
      await http.post(endpoint + '/confirm').send(payload).expect(200);
      await http.post(endpoint + '/confirm').send(payload).expect(200);
      const detail = await http.get(endpoint).expect(200);
      expect(detail.body).toMatchObject({ id: created.body.id, status: 'CONFIRMED', receivedDate: '2020-01-15',
        warehouseCode: warehouseCodes[0], lines: [{ materialId: materialCode, lotId: batchIds[0], quantity: '10.125' }],
      });
      const response = await http.get('/api/v1/stock-reports').query({
        ...scope(0, 0), from: '2020-01-15', to: '2020-01-15',
      }).expect(200);
      expect(response.body.total).toBe(1);
      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]).toMatchObject({ materialCode, warehouseCode: warehouseCodes[0], lotCode: batchCodes[0],
        opening: '0', inbound: '10.125', outbound: '0', closing: '10.125',
      });
      const ledger = await movements(created.body.id);
      expect(ledger).toHaveLength(1);
      const snapshot = await source.read(scope(0, 0), '2020-01-15');
      expect(snapshot.movements.filter(row => row.sourceId === created.body.id).map(row => row.id)).toEqual([ledger[0].id]);
    } finally {
      await app.close();
    }
  });
  it('identifies unavailable report-source configuration independently of the inbound ledger', async () => {
    const receipt = await create(); await confirm(receipt.id);
    const unavailable = new PrismaInventoryQuerySource(db as unknown as PrismaService);
    await expect(unavailable.read(scope(), today())).rejects.toMatchObject({ status: 503, response: { code: 'INVENTORY_SOURCE_UNAVAILABLE' } });
    expect(await movements(receipt.id)).toHaveLength(1);
    expect((await source.read(scope(), today())).movements.filter(row => row.sourceId === receipt.id)).toHaveLength(1);
  });
});