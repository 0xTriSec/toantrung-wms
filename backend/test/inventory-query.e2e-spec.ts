import { InventoryCoreService } from '../src/modules/inventory-core';
import { PrismaInventoryAdapter } from '../src/modules/ai-assistant/tools/adapters/prisma-inventory.adapter';
import { AiReportService } from '../src/modules/ai-report/ai-report.service';
import { spawnSync } from 'child_process';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma.service';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';
import { hashPassword } from '../src/common/password.util';
import {
  InventoryReadPolicy,
  PrismaInventoryQuerySource,
} from '../src/modules/inventory-journal/prisma-inventory-query.source';

// Use the merged migration chain, including auth security migrations, so the
// isolated schema always matches the generated Prisma client and real JWT code.
const policy: InventoryReadPolicy = {
  directions: {
    OPENING: 'IN',
    RECEIPT: 'IN',
    ISSUE: 'OUT',
    REVERSE_IN: 'OUT',
    RETURN: 'IN',
    OUT: 'OUT',
  },
  stockTypes: { NORMAL: 'MATERIAL', TOOLS: 'TOOL', RETURNS: 'RECOVERED' },
  timestampStorage: 'UTC',
  originalCodes: { VT001: 'VTROOT', VT002: 'VTROOT' },
  postedLedgerOnly: true,
  openingEntriesInLedger: true,
};

describe('Inventory Query with real PostgreSQL ledger and JWT', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: PrismaService;
  let scopedDatabaseUrl: string;
  const schema = `inventory_query_${randomUUID().replace(/-/g, '')}`;
  const tokens: Record<string, string> = {};
  const previousPolicy = process.env.INVENTORY_QUERY_POLICY;
  const period = {
    from: '2026-11-01',
    to: '2026-11-30',
    warehouseCode: 'K1',
    materialCode: 'VT001',
    lotCode: 'LOT1',
  };

  beforeAll(async () => {
    const url = process.env.INVENTORY_QUERY_TEST_DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error(
        'Set INVENTORY_QUERY_TEST_DATABASE_URL to an isolated PostgreSQL database ending in _test',
      );
    }
    const target = new URL(url);
    target.searchParams.set('schema', schema);
    scopedDatabaseUrl = target.toString();
    admin = new PrismaService({ datasources: { db: { url } } });
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    const migrationRoot = join(__dirname, '../prisma/migrations');
    const sql = readdirSync(migrationRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .map((name) =>
        readFileSync(join(migrationRoot, name, 'migration.sql'), 'utf8'),
      )
      .join('\n');
    const migrate = spawnSync(
      process.execPath,
      [
        'node_modules/prisma/build/index.js',
        'db',
        'execute',
        '--stdin',
        '--url',
        target.toString(),
      ],
      {
        input: `SET search_path TO "${schema}";\n${sql}`,
        encoding: 'utf8',
        cwd: process.cwd(),
      },
    );
    if (migrate.status !== 0)
      throw new Error(`DB Owner test migration failed: ${migrate.stderr}`);
    prisma = new PrismaService({
      datasources: { db: { url: target.toString() } },
    });
    await prisma.$connect();
    const passwordHash = await hashPassword('InventoryTestPassword123');
    await prisma.permission.createMany({
      data: [
        {
          id: 'journal',
          code: 'journal:view',
          resource: 'journal',
          action: 'view',
        },
        { id: 'stock', code: 'stock:view', resource: 'stock', action: 'view' },
        {
          id: 'outbound-view',
          code: 'outbound:view',
          resource: 'outbound',
          action: 'view',
        },
        {
          id: 'outbound-create',
          code: 'outbound:create',
          resource: 'outbound',
          action: 'create',
        },
        {
          id: 'outbound-confirm',
          code: 'outbound:confirm',
          resource: 'outbound',
          action: 'confirm',
        },
        {
          id: 'outbound-approve',
          code: 'outbound:approve',
          resource: 'outbound',
          action: 'approve',
        },
      ],
    });
    for (const [role, permissions] of [
      [
        'WAREHOUSE_ACCOUNTANT',
        [
          'journal',
          'stock',
          'outbound-view',
          'outbound-create',
          'outbound-confirm',
        ],
      ],
      ['GENERAL_ACCOUNTANT', ['journal', 'stock', 'outbound-approve']],
      ['DIRECTOR', ['journal', 'stock']],
      ['SALES', []],
      ['SUPPLIER', []],
    ] as [string, string[]][]) {
      await prisma.role.create({
        data: {
          id: role,
          code: role,
          name: role,
          permissions: {
            create: permissions.map((permissionId) => ({ permissionId })),
          },
        },
      });
      await prisma.account.create({
        data: {
          id: role,
          roleId: role,
          username: role.toLowerCase(),
          fullName: 'Test account',
          passwordHash,
          mustChangePassword: false,
          partnerId: role === 'SUPPLIER' ? 'SUPPLIER1' : null,
        },
      });
    }
    await prisma.material.createMany({
      data: [
        {
          id: 'material1',
          code: 'VT001',
          name: 'Test material',
          category: 'Test',
          unit: 'piece',
          isActive: false,
        },
        {
          id: 'material2',
          code: 'VT002',
          name: 'Other material',
          category: 'Test',
          unit: 'piece',
        },
      ],
    });
    await prisma.supplier.create({
      data: { id: 'supplier', code: 'SUPPLIER1', name: 'Test supplier' },
    });
    await prisma.projectSite.create({
      data: { id: 'project', code: 'CT1', name: 'Test project' },
    });
    await prisma.$executeRaw`INSERT INTO warehouses(id, warehouse_code, warehouse_name, warehouse_type) VALUES
      ('warehouse', 'K1', 'Test warehouse', 'NORMAL'), ('tools', 'K2', 'Tools', 'TOOLS'), ('recovered', 'K3', 'Recovered', 'RETURNS')`;
    await prisma.$executeRaw`INSERT INTO batches(id, batch_code, material_code, supplier_id) VALUES
      ('lot1', 'LOT1', 'VT001', 'supplier'), ('lot2', 'LOT2', 'VT001', 'supplier'), ('lot-duplicate', 'LOT1', 'VT001', 'supplier')`;
    await prisma.$executeRaw`INSERT INTO goods_receipt_notes(id, receipt_number, warehouse_id, supplier_id, created_by_id, status) VALUES
      ('receipt', 'PN001', 'warehouse', 'supplier', 'WAREHOUSE_ACCOUNTANT', 'POSTED'),
      ('draft', 'DRAFT001', 'warehouse', 'supplier', 'WAREHOUSE_ACCOUNTANT', 'PENDING')`;
    // Draft voucher/details exist but must never enter query totals without a ledger entry.
    await prisma.$executeRaw`INSERT INTO goods_receipt_details(id, receipt_id, material_code, quantity) VALUES
      ('draft-detail', 'draft', 'VT001', 999), ('receipt-detail1', 'receipt', 'VT001', 60), ('receipt-detail2', 'receipt', 'VT001', 40)`;
    await prisma.$executeRaw`INSERT INTO goods_issue_notes(id, issue_number, warehouse_id, project_id, created_by_id, status) VALUES
      ('issue', 'PX001', 'warehouse', 'project', 'WAREHOUSE_ACCOUNTANT', 'POSTED')`;
    await prisma.$executeRaw`INSERT INTO inventories(id, warehouse_id, material_code, batch_id, batch_key, opening_stock, total_imported, total_exported, closing_stock)
      VALUES ('balance', 'warehouse', 'VT001', 'lot1', 'lot1', 0, 110.125, 20, 90.125)`;
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, receipt_id, issue_id, transaction_type, warehouse_id, material_code,
      batch_id, project_id, quantity, transaction_date, performed_by_id) VALUES
      ('opening', 'LEGACY', 'opening', '1', NULL, NULL, 'OPENING', 'warehouse', 'VT001', 'lot1', NULL, 10.125, '2026-10-31 10:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('inbound', 'GOODS_RECEIPT', 'receipt', 'inbound', 'receipt', NULL, 'RECEIPT', 'warehouse', 'VT001', 'lot1', 'project', 100, '2026-11-01 10:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('outbound', 'GOODS_ISSUE', 'issue', 'outbound', NULL, 'issue', 'ISSUE', 'warehouse', 'VT001', 'lot1', 'project', 20, '2026-11-02 10:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('future', 'LEGACY', 'future', '1', NULL, NULL, 'RECEIPT', 'warehouse', 'VT001', 'lot1', NULL, 999, '2026-12-01 00:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('other-lot', 'LEGACY', 'other-lot', '1', NULL, NULL, 'RECEIPT', 'warehouse', 'VT001', 'lot2', NULL, 777, '2026-11-01 10:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('tools', 'LEGACY', 'tools', '1', NULL, NULL, 'RECEIPT', 'tools', 'VT002', NULL, NULL, 5, '2026-11-01 10:00:00', 'WAREHOUSE_ACCOUNTANT'),
      ('recovered', 'LEGACY', 'recovered', '1', NULL, NULL, 'RECEIPT', 'recovered', 'VT002', NULL, NULL, 7, '2026-11-01 10:00:00', 'WAREHOUSE_ACCOUNTANT')`;

    process.env.INVENTORY_QUERY_POLICY = JSON.stringify(policy);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(getOptionsToken())
      .useValue({
        throttlers: [{ name: 'default', ttl: 60000, limit: 10000 }],
        skipIf: () => true,
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    await app.init();
    for (const role of [
      'WAREHOUSE_ACCOUNTANT',
      'GENERAL_ACCOUNTANT',
      'DIRECTOR',
      'SALES',
      'SUPPLIER',
    ]) {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          username: role.toLowerCase(),
          password: 'InventoryTestPassword123',
        })
        .expect(200);
      tokens[role] = login.body.accessToken;
    }
  }, 60000);

  afterAll(async () => {
    if (previousPolicy === undefined) delete process.env.INVENTORY_QUERY_POLICY;
    else process.env.INVENTORY_QUERY_POLICY = previousPolicy;
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
    if (admin) {
      if (!/^inventory_query_[a-f0-9]{32}$/.test(schema))
        throw new Error('Unsafe test schema name');
      await admin.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
      );
      await admin.$disconnect();
    }
  });

  const get = (
    path: string,
    query: Record<string, unknown> = period,
    role = 'WAREHOUSE_ACCOUNTANT',
  ) =>
    request(app.getHttpServer())
      .get(`/api/v1/${path}`)
      .auth(tokens[role], { type: 'bearer' })
      .query(query);

  it('reconciles Mela summary with the stock report for the same period and every filter', async () => {
    for (const filters of [
      { ...period },
      { from: period.from, to: period.to, stockType: 'TOOL' as const },
      { ...period, projectCode: 'CT1' },
      { ...period, materialGroup: 'Test' },
    ]) {
      const report = await get('stock-reports', filters).expect(200);
      const response = await get('ai-report/inventory-summary', filters).expect(
        200,
      );
      const summary = response.body;
      expect(summary.items).toEqual(report.body.items);
      expect(summary.total).toBe(report.body.total);
      expect(summary.period).toEqual({
        from: report.body.from,
        to: report.body.to,
      });
    }
  });

  it('groups approved original codes across lots, preserving traceable detail rows in both summaries', async () => {
    const filters = {
      from: period.from,
      to: period.to,
      materialCode: 'VT001',
      warehouseCode: 'K1',
      groupOriginal: true,
    };
    const report = await get('stock-reports', filters).expect(200);
    expect(report.body.total).toBe(1);
    expect(report.body.items[0]).toMatchObject({
      materialCode: 'VTROOT',
      closing: '867.125',
      details: expect.any(Array),
    });
    expect(
      report.body.items[0].details
        .map((item: { lotId: string }) => item.lotId)
        .sort(),
    ).toEqual(['lot1', 'lot2']);
    expect(
      (await new AiReportService(prisma).inventorySummary(filters)).items,
    ).toEqual(report.body.items);
  });

  it('only exposes posted reusable recovered lots and derives the source project from the return voucher', async () => {
    await prisma.$executeRaw`INSERT INTO material_returns(id, return_number, project_id, return_warehouse_id, return_date, returned_by_id, status)
      VALUES ('reuse-good', 'RT-G', 'project', 'recovered', '2026-11-03', 'WAREHOUSE_ACCOUNTANT', 'POSTED'),
        ('reuse-pending', 'RT-P', 'project', 'recovered', '2026-11-03', 'WAREHOUSE_ACCOUNTANT', 'POSTED'),
        ('reuse-repair', 'RT-R', 'project', 'recovered', '2026-11-03', 'WAREHOUSE_ACCOUNTANT', 'POSTED')`;
    try {
      await prisma.$executeRaw`INSERT INTO material_return_details(id, return_id, material_code, batch_id, reconciliation_quantity, material_condition)
        VALUES ('reuse-good', 'reuse-good', 'VT001', 'lot1', 10, 'TOT'),
          ('reuse-pending', 'reuse-pending', 'VT001', 'lot2', 10, 'CHUA_QC'),
          ('reuse-repair', 'reuse-repair', 'VT001', 'lot-duplicate', 10, 'CAN_SUA')`;
      await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, return_id, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
        VALUES ('reuse-good-in', 'MATERIAL_RETURN', 'reuse-good', 'reuse-good', 'reuse-good', 'RECEIPT', 'recovered', 'VT001', 'lot1', 10, '2026-11-03', 'WAREHOUSE_ACCOUNTANT'),
          ('reuse-pending-in', 'MATERIAL_RETURN', 'reuse-pending', 'reuse-pending', 'reuse-pending', 'RECEIPT', 'recovered', 'VT001', 'lot2', 10, '2026-11-03', 'WAREHOUSE_ACCOUNTANT'),
          ('reuse-repair-in', 'MATERIAL_RETURN', 'reuse-repair', 'reuse-repair', 'reuse-repair', 'RECEIPT', 'recovered', 'VT001', 'lot-duplicate', 10, '2026-11-03', 'WAREHOUSE_ACCOUNTANT'),
          ('reuse-out', 'LEGACY', 'reuse-out', '1', NULL, 'ISSUE', 'recovered', 'VT001', 'lot1', 2, '2026-11-04', 'WAREHOUSE_ACCOUNTANT')`;
      const result = await new AiReportService(prisma).reuseSuggestions({});
      expect(result.total).toBe(1);
      expect(result.items[0]).toMatchObject({
        lotId: 'lot1',
        lotCode: 'LOT1',
        projectCode: 'CT1',
        quantity: '8',
        condition: 'TOT',
      });
      // A second detail for the same source/lot is ambiguous: fail closed, do not borrow GOOD from another row.
      await prisma.$executeRaw`INSERT INTO material_return_details(id, return_id, material_code, batch_id, reconciliation_quantity, material_condition)
        VALUES ('reuse-ambiguous', 'reuse-good', 'VT001', 'lot1', 1, 'LOAI_BO')`;
      expect(
        (await new AiReportService(prisma).reuseSuggestions({})).total,
      ).toBe(0);
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id LIKE 'reuse-%'`;
      await prisma.$executeRaw`DELETE FROM material_returns WHERE id LIKE 'reuse-%'`;
    }
  });

  it('sums all lots from the latest approved count session in PostgreSQL and excludes future sessions', async () => {
    const ids = ['count-old', 'count-latest', 'count-future'];
    await prisma.stockTakeNote.createMany({
      data: ids.map((id, index) => ({
        id,
        stockTakeNumber: id,
        warehouseId: 'warehouse',
        stockTakePeriod: '2026-11',
        stockTakeDate: new Date(
          ['2026-11-01', '2026-11-20', '2026-12-01'][index],
        ),
        stockTakerId: 'WAREHOUSE_ACCOUNTANT',
        approvedById: 'GENERAL_ACCOUNTANT',
        approvedAt: new Date(['2026-11-29', '2026-11-21', '2026-12-02'][index]),
        status: 'APPROVED',
      })),
    });
    try {
      await prisma.stockTakeDetail.createMany({
        data: [
          {
            id: 'count-old-lot1',
            stockTakeId: 'count-old',
            batchId: 'lot1',
            actualQuantity: '999',
            countedAt: new Date('2026-11-29'),
          },
          {
            id: 'count-old-lot2',
            stockTakeId: 'count-old',
            batchId: 'lot2',
            actualQuantity: '888',
            countedAt: new Date('2026-11-29'),
          },
          {
            id: 'count-latest-lot1',
            stockTakeId: 'count-latest',
            batchId: 'lot1',
            actualQuantity: '0.1',
            countedAt: new Date('2026-11-20'),
          },
          {
            id: 'count-latest-lot2',
            stockTakeId: 'count-latest',
            batchId: 'lot2',
            actualQuantity: '0.2',
            countedAt: new Date('2026-11-21'),
          },
          {
            id: 'count-future-lot1',
            stockTakeId: 'count-future',
            batchId: 'lot1',
            actualQuantity: '500',
            countedAt: new Date('2026-12-01'),
          },
        ].map((detail) => ({
          ...detail,
          materialCode: 'VT001',
          systemQuantity: '0',
          discrepancyQuantity: detail.actualQuantity,
        })),
      });
      const adapter = new PrismaInventoryAdapter(prisma);
      const result = await adapter.getLowStockAlerts({
        from: period.from,
        to: period.to,
        materialCode: 'VT001',
        warehouseCode: 'K1',
        actualStockSource: 'APPROVED_COUNT',
      });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        closing: '0.3',
        actualCountDate: '2026-11-20T00:00:00.000Z',
      });
      const ledger = await adapter.getLowStockAlerts({
        from: period.from,
        to: period.to,
        materialCode: 'VT001',
        warehouseCode: 'K1',
        actualStockSource: 'LEDGER',
      });
      expect(ledger.items[0].closing).toBe('867.125');
      expect(ledger.items[0].actualCountDate).toBeNull();
    } finally {
      await prisma.stockTakeNote.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it.each(['TOT', 'TAI_SU_DUNG'])(
    'connects a %s recovered suggestion to partial outbound confirmation and idempotent replay without touching other stock',
    async (condition) => {
      const key = randomUUID().replace(/-/g, '').toUpperCase();
      const code = 'REC_' + key;
      const warehouseId = randomUUID();
      const otherWarehouseId = randomUUID();
      const batchId = randomUUID();
      const otherBatchId = randomUUID();
      const projectId = randomUUID();
      const recipientId = randomUUID();
      const returns = [randomUUID(), randomUUID(), randomUUID()];
      let outboundId: string | undefined;
      const core = app.get(InventoryCoreService);
      const post = (path: string, role = 'WAREHOUSE_ACCOUNTANT') =>
        request(app.getHttpServer())
          .post('/api/v1/' + path)
          .auth(tokens[role], { type: 'bearer' });
      const balances = async () =>
        (
          await prisma.inventory.findMany({
            where: { materialCode: code },
            orderBy: [{ warehouseId: 'asc' }, { batchKey: 'asc' }],
          })
        ).map((item) => ({
          warehouseId: item.warehouseId,
          batchId: item.batchId,
          closing: item.closingStock!.toFixed(3),
          imported: item.totalImported!.toFixed(3),
          exported: item.totalExported!.toFixed(3),
        }));
      const report = async () =>
        (
          await get('stock-reports', {
            from: '2026-11-01',
            to: '2026-11-30',
            materialCode: code,
            stockType: 'RECOVERED',
          }).expect(200)
        ).body;
      try {
        await prisma.warehouse.createMany({
          data: [
            {
              id: warehouseId,
              warehouseCode: 'REC_A_' + key,
              warehouseName: 'Fictional recovered warehouse A',
              warehouseType: 'RETURNS',
            },
            {
              id: otherWarehouseId,
              warehouseCode: 'REC_B_' + key,
              warehouseName: 'Fictional recovered warehouse B',
              warehouseType: 'RETURNS',
            },
          ],
        });
        await prisma.material.create({
          data: {
            code,
            name: 'Fictional recovered material',
            category: 'Test',
            unit: 'piece',
          },
        });
        await prisma.batch.createMany({
          data: [
            {
              id: batchId,
              batchCode: 'DUPLICATE_LOT',
              materialCode: code,
              supplierId: 'supplier',
            },
            {
              id: otherBatchId,
              batchCode: 'DUPLICATE_LOT',
              materialCode: code,
              supplierId: 'supplier',
            },
          ],
        });
        await prisma.projectSite.create({
          data: {
            id: projectId,
            code: 'SRC_' + key,
            name: 'Fictional origin',
            contractNumber: 'TEST_' + key,
          },
        });
        await prisma.outboundRecipient.create({
          data: {
            id: recipientId,
            code: 'RECIP_' + key,
            name: 'Fictional recipient',
          },
        });
        const dimensions = [
          { warehouseId, batchId, quantity: '10.125' },
          { warehouseId, batchId: otherBatchId, quantity: '20.250' },
          { warehouseId: otherWarehouseId, batchId, quantity: '30.375' },
        ];
        for (const [index, dimension] of dimensions.entries()) {
          const detailId = randomUUID();
          await prisma.$transaction(async (tx) => {
            await tx.materialReturn.create({
              data: {
                id: returns[index],
                returnNumber: 'RET' + index + key,
                projectId,
                returnWarehouseId: dimension.warehouseId,
                returnDate: new Date('2026-11-05'),
                returnedById: 'WAREHOUSE_ACCOUNTANT',
                status: 'POSTED',
                details: {
                  create: {
                    id: detailId,
                    materialCode: code,
                    batchId: dimension.batchId,
                    reconciliationQuantity: dimension.quantity,
                    materialCondition: condition,
                  },
                },
              },
            });
            await core.postReturn(
              { context: tx },
              {
                sourceType: 'MATERIAL_RETURN',
                sourceId: returns[index],
                warehouseId: dimension.warehouseId,
                projectId,
                transactionDate: '2026-11-05',
                performedById: 'WAREHOUSE_ACCOUNTANT',
                lines: [
                  {
                    lineKey: detailId,
                    materialId: code,
                    lotId: dimension.batchId,
                    quantity: dimension.quantity,
                  },
                ],
              },
            );
          });
        }
        // Both HTTP APIs must read fresh snapshots around a real Core posting.
        // Only master data/return documents above are fixtures; ledger writes
        // use postReturn and the outbound HTTP confirmation below.
        const freshnessFilters = {
          from: '2026-11-01',
          to: '2026-11-30',
          warehouseCode: 'REC_A_' + key,
          materialCode: code,
          stockType: 'RECOVERED',
        };
        const readFreshPair = async () => {
          const stock = (await get('stock-reports', freshnessFilters)
            .expect('Cache-Control', 'no-store').expect(200)).body;
          const summary = (await get('ai-report/inventory-summary', freshnessFilters)
            .expect('Cache-Control', 'no-store').expect(200)).body;
          expect(summary.items).toEqual(stock.items);
          expect(summary.total).toBe(stock.total);
          expect(summary.period).toEqual({ from: stock.from, to: stock.to });
          for (const value of [stock.asOf, summary.asOf]) {
            expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
            expect(Number.isFinite(Date.parse(value))).toBe(true);
            expect(value).not.toBe(freshnessFilters.to);
          }
          return { stock, summary };
        };
        const beforePair = await readFreshPair();
        const selectedRow = (body: { items: { lotId: string }[] }) =>
          body.items.find((item) => item.lotId === batchId);
        expect(selectedRow(beforePair.stock)).toMatchObject({
          opening: '0', inbound: '10.125', outbound: '0', closing: '10.125',
        });
        const before = await balances();
        const suggestions = await get('ai-report/reuse-suggestions', {
          materialCode: code,
        }).expect(200);
        expect(suggestions.body.total).toBe(3);
        const suggestion = suggestions.body.items.find(
          (item: { warehouseCode: string; lotId: string }) =>
            item.warehouseCode === 'REC_A_' + key && item.lotId === batchId,
        );
        expect(suggestion).toMatchObject({
          materialCode: code,
          quantity: '10.125',
          lotCode: 'DUPLICATE_LOT',
          projectCode: 'SRC_' + key,
          condition,
          qcBadge: 'Đã đạt QC',
        });
        // Resolve code through the real warehouse API, never pass a code to a UUID DTO.
        const warehouses = await get('warehouses/all', {}).expect(200);
        const selectedWarehouse = warehouses.body.items.find(
          (item: { warehouseCode: string }) =>
            item.warehouseCode === suggestion.warehouseCode,
        );
        expect(selectedWarehouse).toMatchObject({
          id: warehouseId,
          warehouseType: 'RETURNS',
        });
        const created = await post('outbound-vouchers')
          .send({
            warehouseId: selectedWarehouse.id,
            projectId,
            recipientId,
            issueDate: '2026-11-05',
            lines: [
              {
                materialCode: suggestion.materialCode,
                batchId: suggestion.lotId,
                quantity: '3.125',
              },
            ],
          })
          .expect(201);
        outboundId = created.body.id;
        expect(created.body).toMatchObject({
          status: 'DRAFT',
          warehouseId,
          lines: [
            expect.objectContaining({
              materialCode: code,
              batchId: suggestion.lotId,
              quantity: '3.125',
            }),
          ],
        });
        expect(await balances()).toEqual(before);
        const approval = await post(
          'outbound-vouchers/' + outboundId + '/approve',
          'GENERAL_ACCOUNTANT',
        ).expect(200);
        expect(approval.body.status).toBe('APPROVED');
        expect(await balances()).toEqual(before);
        expect(
          await prisma.inventoryTransaction.count({
            where: { sourceType: 'OUTBOUND_VOUCHER', sourceId: outboundId },
          }),
        ).toBe(0);
        const confirmed = await post(
          'outbound-vouchers/' + outboundId + '/confirm',
        ).expect(200);
        expect(confirmed.body.status).toBe('CONFIRMED');
        // Call both report APIs immediately after confirmation commits: no
        // sleeps, cache expiry, or direct SQL insert stands in for posting.
        const afterPair = await readFreshPair();
        expect(selectedRow(afterPair.stock)).toMatchObject({
          opening: '0', inbound: '10.125', outbound: '3.125', closing: '7',
        });
        for (const endpoint of ['stock', 'summary'] as const) {
          expect(Date.parse(afterPair[endpoint].asOf)).toBeGreaterThan(
            Date.parse(beforePair[endpoint].asOf),
          );
        }

        const after = await balances();
        expect(after).toEqual(
          before.map((item) =>
            item.warehouseId === warehouseId && item.batchId === batchId
              ? { ...item, closing: '7.000', exported: '3.125' }
              : item,
          ),
        );
        const posted = await prisma.inventoryTransaction.findMany({
          where: { sourceType: 'OUTBOUND_VOUCHER', sourceId: outboundId },
        });
        expect(posted).toHaveLength(1);
        expect(posted[0]).toMatchObject({
          warehouseId,
          batchId,
          materialCode: code,
          transactionType: 'OUT',
        });
        expect(posted[0].quantity.toFixed(3)).toBe('3.125');
        // Core returns and the confirmed issue share one business day. Until
        // official posting order is persisted, never present display-rank balances.
        const pendingCard = await get('stock-cards/' + code, {
          from: '2026-11-05',
          to: '2026-11-05',
          warehouseCode: suggestion.warehouseCode,
        }).expect(200);
        expect(pendingCard.body).toMatchObject({
          opening: '0',
          inbound: '30.375',
          outbound: '3.125',
          closing: '27.25',
          total: 3,
          runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
          orderStatus: 'DISPLAY_ONLY',
        });
        expect(
          pendingCard.body.items.every(
            (item: { balance: null }) => item.balance === null,
          ),
        ).toBe(true);
        const laterPage = await get('stock-cards/' + code, {
          from: '2026-11-05',
          to: '2026-11-05',
          warehouseCode: suggestion.warehouseCode,
          page: 2,
          pageSize: 1,
        }).expect(200);
        expect(laterPage.body).toMatchObject({
          closing: '27.25',
          total: 3,
          runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
        });
        expect(laterPage.body.items[0].balance).toBeNull();
        const afterReport = await report();
        expect(afterReport.total).toBe(3);
        expect(
          afterReport.items.find(
            (item: { warehouseCode: string; lotId: string }) =>
              item.warehouseCode === suggestion.warehouseCode &&
              item.lotId === suggestion.lotId,
          ),
        ).toMatchObject({ inbound: '10.125', outbound: '3.125', closing: '7' });
        const replay = await post(
          'outbound-vouchers/' + outboundId + '/confirm',
        ).expect(200);
        expect(replay.body).toEqual(confirmed.body);
        expect(await balances()).toEqual(after);
        expect(
          await prisma.inventoryTransaction.count({
            where: { sourceType: 'OUTBOUND_VOUCHER', sourceId: outboundId },
          }),
        ).toBe(1);
        expect((await report()).items).toEqual(afterReport.items);
        const remaining = await get('ai-report/reuse-suggestions', {
          materialCode: code,
        }).expect(200);
        expect(remaining.body.total).toBe(3);
        expect(
          remaining.body.items.find(
            (item: { warehouseCode: string; lotId: string }) =>
              item.warehouseCode === suggestion.warehouseCode &&
              item.lotId === suggestion.lotId,
          ).quantity,
        ).toBe('7');
      } finally {
        // Only fictional fixtures in the test's isolated schema are removed.
        await prisma.inventoryTransaction.deleteMany({
          where: { materialCode: code },
        });
        await prisma.projectMaterialCard.deleteMany({
          where: { materialCode: code },
        });
        await prisma.goodsIssueDetail.deleteMany({
          where: { materialCode: code },
        });
        if (outboundId) {
          await prisma.auditLog.deleteMany({ where: { entityId: outboundId } });
          await prisma.goodsIssueNote.deleteMany({ where: { id: outboundId } });
        }
        await prisma.inventory.deleteMany({ where: { materialCode: code } });
        await prisma.materialReturn.deleteMany({
          where: { id: { in: returns } },
        });
        await prisma.batch.deleteMany({ where: { materialCode: code } });
        await prisma.material.deleteMany({ where: { code } });
        await prisma.projectSite.deleteMany({ where: { id: projectId } });
        await prisma.outboundRecipient.deleteMany({
          where: { id: recipientId },
        });
        await prisma.warehouse.deleteMany({
          where: { id: { in: [warehouseId, otherWarehouseId] } },
        });
      }
    },
  );

  it('Mela sees a newly posted ledger line on the next identical request', async () => {
    const mela = new AiReportService(prisma);
    const before = await mela.inventorySummary(period);
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
      VALUES ('mela-fresh', 'LEGACY', 'mela-fresh', '1', 'RECEIPT', 'warehouse', 'VT001', 'lot1', 0.001, '2026-11-03', 'WAREHOUSE_ACCOUNTANT')`;
    try {
      const after = await mela.inventorySummary(period);
      expect(before.items[0].closing).toBe('90.125');
      expect(after.items[0].closing).toBe('90.126');
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'mela-fresh'`;
    }
  });

  it('filters category in SQL and exposes catalog metadata without changing the ledger', async () => {
    const response = await get('stock-reports', {
      ...period,
      materialGroup: 'Test',
    }).expect(200);
    expect(response.body.items[0]).toMatchObject({
      materialGroup: 'Test',
      closing: '90.125',
    });
    expect(
      (
        await get('stock-reports', {
          ...period,
          materialGroup: 'Missing',
        }).expect(200)
      ).body.total,
    ).toBe(0);
  });

  it('does not let an undated opening in another stock type block the selected stock type', async () => {
    await prisma.$executeRaw`INSERT INTO inventories(id, warehouse_id, material_code, batch_key, opening_stock, total_imported, total_exported, closing_stock)
      VALUES ('unrelated-opening', 'tools', 'VT002', '', 10, 0, 0, 10)`;
    try {
      const response = await get('stock-reports', {
        from: period.from,
        to: period.to,
        stockType: 'MATERIAL',
      }).expect(200);
      expect(
        response.body.items.every(
          (item: { stockType: string }) => item.stockType === 'MATERIAL',
        ),
      ).toBe(true);
      expect(
        (
          await get('stock-reports', {
            from: period.from,
            to: period.to,
            stockType: 'TOOL',
          }).expect(503)
        ).body.code,
      ).toBe('INVENTORY_OPENING_UNDATED');
    } finally {
      await prisma.$executeRaw`DELETE FROM inventories WHERE id = 'unrelated-opening'`;
    }
  });

  it('reconciles journal, card, report and the shared balance without multiplying voucher detail rows', async () => {
    const journal = await get('inventory-journals').expect(200);
    const card = await get('stock-cards/VT001').expect(200);
    const report = await get('stock-reports').expect(200);
    expect(journal.body.items.map((m: { id: string }) => m.id)).toEqual([
      'outbound',
      'inbound',
    ]);
    expect(card.body).toMatchObject({
      opening: '10.125',
      inbound: '100',
      outbound: '20',
      closing: '90.125',
    });
    expect(report.body.items[0]).toMatchObject({
      lotId: 'lot1',
      opening: '10.125',
      inbound: '100',
      outbound: '20',
      closing: '90.125',
    });
    const [balance] = await prisma.$queryRaw<
      { closing: string }[]
    >`SELECT closing_stock::text AS closing FROM inventories WHERE id = 'balance'`;
    expect(new Prisma.Decimal(card.body.closing).equals(balance.closing)).toBe(
      true,
    );
    expect(card.body).toMatchObject({
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
      orderStatus: 'DISPLAY_ONLY',
    });
    expect(card.body.items.map((m: { balance: null }) => m.balance)).toEqual([
      null,
      null,
    ]);
  });

  it('returns ledger ID, voucher ID/number and actor for tracing', async () => {
    const { body } = await get('inventory-journals', {
      ...period,
      operationType: 'ISSUE',
      projectCode: 'CT1',
    }).expect(200);
    expect(body.total).toBe(1);
    expect(body.items[0]).toMatchObject({
      id: 'outbound',
      documentNumber: 'PX001',
      sourceType: 'ISSUE',
      sourceId: 'issue',
      performedById: 'WAREHOUSE_ACCOUNTANT',
    });
  });

  it('filters exact dimensions, rejects SQL injection as a literal, and separates tool/recovered stock', async () => {
    for (const key of [
      'warehouseCode',
      'materialCode',
      'lotCode',
      'projectCode',
    ]) {
      expect(
        (
          await get('inventory-journals', {
            ...period,
            [key]: "x' OR 1=1 --",
          }).expect(200)
        ).body.total,
      ).toBe(0);
    }
    for (const [stockType, closing] of [
      ['TOOL', '5'],
      ['RECOVERED', '7'],
    ]) {
      const { body } = await get('stock-reports', {
        from: period.from,
        to: period.to,
        stockType,
      }).expect(200);
      expect(body.items).toHaveLength(1);
      expect(body.items[0].closing).toBe(closing);
    }
  });

  it('preserves full balances when paginating and labels project movements', async () => {
    const { body } = await get('stock-cards/VT001', {
      ...period,
      page: 2,
      pageSize: 1,
    }).expect(200);
    expect(body).toMatchObject({
      total: 2,
      opening: '10.125',
      closing: '90.125',
    });
    expect(body.items[0]).toMatchObject({ id: 'outbound', balance: null });
    expect(
      (
        await get('stock-cards/VT001', {
          ...period,
          projectCode: 'CT1',
        }).expect(200)
      ).body,
    ).toMatchObject({
      scope: 'PROJECT_MOVEMENTS',
      opening: '0',
      closing: '80',
    });
  });

  it('handles UTC to Vietnamese day boundaries and opening-only periods', async () => {
    const { body } = await get('stock-cards/VT001', {
      ...period,
      from: '2026-11-03',
    }).expect(200);
    expect(body).toMatchObject({
      total: 0,
      opening: '90.125',
      closing: '90.125',
    });
    // 17:00 UTC Nov 30 is already Dec 1 in Vietnam and must be excluded.
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
      VALUES ('boundary', 'LEGACY', 'boundary', '1', 'RECEIPT', 'warehouse', 'VT001', 'lot1', 3, '2026-11-30 17:00:00', 'WAREHOUSE_ACCOUNTANT')`;
    try {
      expect((await get('stock-cards/VT001').expect(200)).body.closing).toBe(
        '90.125',
      );
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'boundary'`;
    }
  });

  it('fails on unknown operation types and undated opening balances instead of returning false totals', async () => {
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
      VALUES ('unknown', 'LEGACY', 'unknown', '1', 'UNMAPPED', 'warehouse', 'VT001', 'lot1', 1, '2026-11-03', 'WAREHOUSE_ACCOUNTANT')`;
    try {
      expect((await get('stock-reports').expect(503)).body.code).toBe(
        'INVENTORY_CONTRACT_MISMATCH',
      );
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'unknown'`;
    }
    await prisma.$executeRaw`UPDATE inventories SET opening_stock = 10 WHERE id = 'balance'`;
    try {
      expect((await get('stock-reports').expect(503)).body.code).toBe(
        'INVENTORY_OPENING_UNDATED',
      );
    } finally {
      await prisma.$executeRaw`UPDATE inventories SET opening_stock = 0 WHERE id = 'balance'`;
    }
  });

  it('uses the canonical ledger for reversal entries', async () => {
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
      VALUES ('reversal', 'LEGACY', 'reversal', '1', 'REVERSE_IN', 'warehouse', 'VT001', 'lot1', 100, '2026-11-03', 'WAREHOUSE_ACCOUNTANT')`;
    try {
      expect((await get('stock-cards/VT001').expect(200)).body).toMatchObject({
        outbound: '120',
        closing: '-9.875',
      });
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'reversal'`;
    }
  });

  it('keeps different batch IDs separate even when their human-readable lot codes match', async () => {
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
      VALUES ('duplicate-lot-code', 'LEGACY', 'duplicate-lot-code', '1', 'RECEIPT', 'warehouse', 'VT001', 'lot-duplicate', 2, '2026-11-03', 'WAREHOUSE_ACCOUNTANT')`;
    try {
      const { body } = await get('stock-reports').expect(200);
      expect(body.total).toBe(2);
      expect(body.items.map((m: { lotId: string }) => m.lotId).sort()).toEqual([
        'lot-duplicate',
        'lot1',
      ]);
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'duplicate-lot-code'`;
    }
  });

  it('keeps one consistent snapshot when another connection posts during the read', async () => {
    const writer = new PrismaService({
      datasources: { db: { url: scopedDatabaseUrl } },
    });
    let posted = false;
    const observer = {
      $transaction: (
        work: (tx: Prisma.TransactionClient) => Promise<unknown>,
        options: {
          isolationLevel: Prisma.TransactionIsolationLevel;
          timeout: number;
        },
      ) =>
        prisma.$transaction(async (tx) => {
          const proxy = new Proxy(tx, {
            get(target, key) {
              if (key !== '$queryRaw') return Reflect.get(target, key);
              return async (...args: unknown[]) => {
                const result = await Reflect.apply(
                  target.$queryRaw,
                  target,
                  args,
                );
                if (!posted) {
                  posted = true;
                  await writer.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, batch_id, quantity, transaction_date, performed_by_id)
                  VALUES ('concurrent-post', 'LEGACY', 'concurrent-post', '1', 'RECEIPT', 'warehouse', 'VT001', 'lot1', 0.875, '2026-11-03', 'WAREHOUSE_ACCOUNTANT')`;
                }
                return result;
              };
            },
          });
          return work(proxy);
        }, options),
    } as unknown as PrismaService;
    try {
      const during = await new PrismaInventoryQuerySource(
        observer,
        policy,
      ).read({ warehouseCode: 'K1', lotCode: 'LOT1' }, period.to);
      expect(posted).toBe(true);
      expect(during.movements.some((m) => m.id === 'concurrent-post')).toBe(
        false,
      );
      const after = await new PrismaInventoryQuerySource(prisma, policy).read(
        { warehouseCode: 'K1', lotCode: 'LOT1' },
        period.to,
      );
      expect(after.movements.some((m) => m.id === 'concurrent-post')).toBe(
        true,
      );
    } finally {
      await writer.$executeRaw`DELETE FROM inventory_transactions WHERE id = 'concurrent-post'`;
      await writer.$disconnect();
    }
  });

  it('rejects oversized snapshots instead of silently truncating history', async () => {
    await prisma.$executeRaw`INSERT INTO inventory_transactions(id, source_type, source_id, source_line_key, transaction_type, warehouse_id, material_code, quantity, transaction_date, performed_by_id)
      SELECT 'scan-limit-' || n, 'LEGACY', 'scan-limit-' || n, '1', 'RECEIPT', 'warehouse', 'VT002', 1, CASE WHEN n <= 30000 THEN TIMESTAMP '2026-11-03' ELSE TIMESTAMP '2026-11-04' END, 'WAREHOUSE_ACCOUNTANT'
      FROM generate_series(1, 50001) n`;
    try {
      const started = performance.now();
      const large = await get('stock-reports', {
        to: '2026-11-03',
        materialCode: 'VT002',
        warehouseCode: 'K1',
      }).expect(200);
      const elapsed = performance.now() - started;
      expect(large.body.total).toBe(1);
      expect(large.body.items[0].closing).toBe('30000');
      console.info(
        'Inventory Query 30000-row HTTP report (ms):',
        Math.round(elapsed),
      );
      // NFR07 is measured, not hard-coded as a flaky CI timing assertion.
      // Rows in another known stock type must not exhaust the selected scope.
      const scoped = await get('stock-reports', {
        to: period.to,
        materialCode: 'VT002',
        stockType: 'TOOL',
      }).expect(200);
      expect(scoped.body.total).toBe(1);
      expect(scoped.body.items[0].closing).toBe('5');
      const { body } = await get('stock-reports', {
        to: period.to,
        materialCode: 'VT002',
        warehouseCode: 'K1',
      }).expect(503);
      expect(body.code).toBe('INVENTORY_QUERY_TOO_LARGE');
    } finally {
      await prisma.$executeRaw`DELETE FROM inventory_transactions WHERE id LIKE 'scan-limit-%'`;
    }
  }, 20000);

  it('enforces all five roles with real JWT and database permissions', async () => {
    await request(app.getHttpServer()).get('/api/v1/stock-reports').expect(401);
    for (const role of [
      'WAREHOUSE_ACCOUNTANT',
      'GENERAL_ACCOUNTANT',
      'DIRECTOR',
    ])
      await get('inventory-journals', period, role).expect(200);
    await get('stock-reports', period, 'DIRECTOR').expect(200);
    for (const role of ['SALES', 'SUPPLIER']) {
      for (const path of [
        'inventory-journals',
        'stock-cards/VT001',
        'stock-reports',
      ])
        await get(path, period, role).expect(403);
    }
  });

  it('cannot modify ledger or balances in a source transaction', async () => {
    const source = new PrismaInventoryQuerySource(prisma, policy);
    const before =
      await prisma.$queryRaw`SELECT * FROM inventories ORDER BY id`;
    await source.read({}, '2026-11-30');
    expect(
      await prisma.$queryRaw`SELECT * FROM inventories ORDER BY id`,
    ).toEqual(before);
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$executeRaw`UPDATE inventories SET closing_stock = 0`;
      }),
    ).rejects.toBeDefined();
  });
});
