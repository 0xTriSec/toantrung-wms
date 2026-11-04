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
  directions: { OPENING: 'IN', RECEIPT: 'IN', ISSUE: 'OUT', REVERSE_IN: 'OUT' },
  stockTypes: { NORMAL: 'MATERIAL', TOOLS: 'TOOL', RETURNS: 'RECOVERED' },
  timestampStorage: 'UTC',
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
      ],
    });
    for (const [role, permissions] of [
      ['WAREHOUSE_ACCOUNTANT', ['journal', 'stock']],
      ['GENERAL_ACCOUNTANT', ['journal', 'stock']],
      ['DIRECTOR', ['stock']],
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

  it('reconciles journal, card, report and the shared balance without multiplying voucher detail rows', async () => {
    const journal = await get('inventory-journals').expect(200);
    const card = await get('stock-cards/VT001').expect(200);
    const report = await get('stock-reports').expect(200);
    expect(journal.body.items.map((m: { id: string }) => m.id)).toEqual([
      'inbound',
      'outbound',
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
    expect(card.body.items.map((m: { balance: string }) => m.balance)).toEqual([
      '110.125',
      '90.125',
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
    expect(body.items[0]).toMatchObject({ id: 'outbound', balance: '90.125' });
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
      SELECT 'scan-limit-' || n, 'LEGACY', 'scan-limit-' || n, '1', 'RECEIPT', 'warehouse', 'VT002', 1, TIMESTAMP '2026-11-03', 'WAREHOUSE_ACCOUNTANT'
      FROM generate_series(1, 50001) n`;
    try {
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
    for (const role of ['WAREHOUSE_ACCOUNTANT', 'GENERAL_ACCOUNTANT'])
      await get('inventory-journals', period, role).expect(200);
    await get('inventory-journals', period, 'DIRECTOR').expect(403);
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
