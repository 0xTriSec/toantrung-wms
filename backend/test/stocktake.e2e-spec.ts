import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma.service';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';
import {
  assertSafeTestDatabaseUrl,
  cleanupTestFixtures,
} from '../src/common/test-database-guard';

describe('Stocktake PostgreSQL + AppModule + JWT (real adapters)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let warehouseToken: string;
  let generalToken: string;
  let directorToken: string;
  let salesToken: string;
  let actorId: string;
  let fixture: any;
  // Khoá/mã vật tư test đã tạo -> dọn trong afterAll để lần chạy sau không
  // còn sót dữ liệu rác trong DB test (sự cố 2026-11-29: inventories.opening_stock
  // <> 0 làm API Nhật ký trả 503 INVENTORY_OPENING_UNDATED).
  const createdKeys: string[] = [];
  beforeAll(async () => {
    const url = assertSafeTestDatabaseUrl(
      process.env.STOCKTAKE_TEST_DATABASE_URL ||
        process.env.MASTER_DATA_TEST_DATABASE_URL,
      'STOCKTAKE_TEST_DATABASE_URL (hoặc MASTER_DATA_TEST_DATABASE_URL)',
    );
    if (process.env.NODE_ENV !== 'test')
      throw new Error('NODE_ENV=test is required for integration tests');
    process.env.DATABASE_URL = url;
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
    db = app.get(PrismaService);
    const login = async (username: string) =>
      (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ username, password: 'Password123' })
          .expect(200)
      ).body;
    const w = await login('ketoankho01');
    warehouseToken = w.accessToken;
    actorId = w.user.id;
    generalToken = (await login('ketoantonghop01')).accessToken;
    directorToken = (await login('giamdoc01')).accessToken;
    salesToken = (await login('kinhdoanh01')).accessToken;
  });
  afterAll(async () => {
    // Dọn dữ liệu test TRƯỚC khi đóng app: kho "Fictional ...", vật tư
    // "Fictional ...", phiếu kiểm kê và inventories.opening_stock tạo ở
    // beforeEach không được sót lại trong DB test.
    if (db) {
      try {
        await cleanupTestFixtures(db, createdKeys);
      } catch {
        // Dọn dẹp là best-effort: không được làm FAIL test chỉ vì dọn.
      }
    }
    if (app) await app.close();
  });
  beforeEach(async () => {
    const key = 'TV4S_' + randomUUID().replace(/-/g, '').slice(0, 12);
    createdKeys.push(key);
    const warehouse = await db.warehouse.create({
      data: {
        warehouseCode: key,
        warehouseName: 'Fictional stocktake warehouse',
        warehouseType: 'NORMAL',
      },
    });
    const materials = [];
    for (let i = 0; i < 3; i++) {
      const material = await db.material.create({
        data: {
          code: key + '_' + i,
          name: 'Fictional stocktake material',
          category: 'TEST',
          unit: 'piece',
        },
      });
      materials.push(material);
      await db.inventory.create({
        data: {
          warehouseId: warehouse.id,
          materialCode: material.code,
          batchKey: '',
          openingStock: '10.100',
          closingStock: '10.100',
        },
      });
    }
    fixture = { key, warehouse, materials };
  });
  const createInput = (overrides: Record<string, unknown> = {}) => ({
    warehouseId: fixture.warehouse.id,
    stockTakeNumber: fixture.key,
    stockTakePeriod: 'TEST',
    stockTakeDate: '2026-11-08',
    lines: fixture.materials.map((m: any) => ({ materialCode: m.code })),
    ...overrides,
  });
  const create = async (overrides: Record<string, unknown> = {}) =>
    (
      await request(app.getHttpServer())
        .post('/api/v1/stocktakes')
        .auth(warehouseToken, { type: 'bearer' })
        .send(createInput(overrides))
        .expect(201)
    ).body;
  const counts = (id: string, lines: any[], token = warehouseToken) =>
    request(app.getHttpServer())
      .patch('/api/v1/stocktakes/' + id + '/counts')
      .auth(token, { type: 'bearer' })
      .send({ lines });
  const balances = () =>
    db.inventory.findMany({
      where: { warehouseId: fixture.warehouse.id },
      orderBy: { materialCode: 'asc' },
      select: { closingStock: true, totalImported: true, totalExported: true },
    });
  it('persists uncounted state, exact positive/negative/zero discrepancies and actor/time without adjusting stock', async () => {
    const before = await balances();
    const movements = await db.inventoryTransaction.count();
    const doc = await create();
    expect(
      doc.lines.every(
        (line: any) =>
          line.actualQuantity === null && line.discrepancyQuantity === null,
      ),
    ).toBe(true);
    const initial = await db.stockTakeDetail.findMany({
      where: { stockTakeId: doc.id },
    });
    expect(
      initial.every((l) => !l.isCounted && l.discrepancyQuantity === null),
    ).toBe(true);
    const lines = doc.lines.map((l: any, i: number) => ({
      detailId: l.id,
      actualQuantity: ['12.250', '8.000', '10.100'][i],
      discrepancyReason: 'Fictional test reason',
    }));
    const result = await counts(doc.id, lines).expect(200);
    expect(
      result.body.lines.map((l: any) => l.discrepancyQuantity).sort(),
    ).toEqual(['-2.100', '0.000', '2.150'].sort());
    const stored = await db.stockTakeDetail.findMany({
      where: { stockTakeId: doc.id },
    });
    expect(
      stored.every(
        (l) =>
          l.isCounted &&
          l.countedById === actorId &&
          l.countedAt !== null &&
          l.discrepancyQuantity!.equals(
            l.actualQuantity.minus(l.systemQuantity),
          ),
      ),
    ).toBe(true);
    expect(await balances()).toEqual(before);
    expect(await db.inventoryTransaction.count()).toBe(movements);
    await request(app.getHttpServer())
      .get('/api/v1/stocktakes/' + doc.id)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
  });
  it('distinguishes counted zero, preserves original snapshot and blocks recount', async () => {
    const doc = await create();
    const line = doc.lines[0];
    await db.inventory.updateMany({
      where: {
        warehouseId: fixture.warehouse.id,
        materialCode: line.materialCode,
      },
      data: { closingStock: '17.000' },
    });
    const result = await counts(doc.id, [
      { detailId: line.id, actualQuantity: '0' },
    ]).expect(200);
    const counted = result.body.lines.find((l: any) => l.id === line.id);
    expect(counted).toMatchObject({
      systemQuantity: '10.100',
      actualQuantity: '0.000',
      discrepancyQuantity: '-10.100',
      isCounted: true,
    });
    await counts(doc.id, [{ detailId: line.id, actualQuantity: '1' }]).expect(
      409,
    );
    expect(
      (
        await db.inventory.findFirstOrThrow({
          where: {
            warehouseId: fixture.warehouse.id,
            materialCode: line.materialCode,
          },
        })
      ).closingStock!.toFixed(3),
    ).toBe('17.000');
  });
  it('enforces submit/approve permissions and never adjusts inventory', async () => {
    const doc = await create();
    const before = await balances();
    const submit = () =>
      request(app.getHttpServer())
        .post('/api/v1/stocktakes/' + doc.id + '/submit')
        .auth(warehouseToken, { type: 'bearer' });
    await submit().expect(409);
    await counts(
      doc.id,
      doc.lines.map((l: any) => ({ detailId: l.id, actualQuantity: '10.100' })),
    ).expect(200);
    await submit().expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(200);
    expect(
      (await db.stockTakeNote.findUniqueOrThrow({ where: { id: doc.id } }))
        .status,
    ).toBe('APPROVED');
    await counts(doc.id, [
      { detailId: doc.lines[0].id, actualQuantity: '1' },
    ]).expect(409);
    expect(await balances()).toEqual(before);
  });
  it('rejects malformed quantities/foreign details and JWT without permission', async () => {
    const doc = await create();
    await counts(doc.id, [
      { detailId: doc.lines[0].id, actualQuantity: '-1' },
    ]).expect(400);
    await counts(doc.id, [
      { detailId: randomUUID(), actualQuantity: '0' },
    ]).expect(400);
    await counts(
      doc.id,
      [{ detailId: doc.lines[0].id, actualQuantity: '0' }],
      salesToken,
    ).expect(403);
    await request(app.getHttpServer()).get('/api/v1/stocktakes').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/stocktakes')
      .auth(salesToken, { type: 'bearer' })
      .expect(403);
  });
  it('database constraint rejects an inconsistent persisted discrepancy', async () => {
    const doc = await create();
    const id = doc.lines[0].id;
    await counts(doc.id, [{ detailId: id, actualQuantity: '10.100' }]).expect(
      200,
    );
    await expect(
      db.stockTakeDetail.update({
        where: { id },
        data: { discrepancyQuantity: '999' },
      }),
    ).rejects.toBeDefined();
    expect(
      (
        await db.stockTakeDetail.findUniqueOrThrow({ where: { id } })
      ).discrepancyQuantity!.toFixed(3),
    ).toBe('0.000');
  });

  it('rejects missing warehouse/material/batch and a batch belonging to another material', async () => {
    const supplier = await db.supplier.create({
      data: {
        code: fixture.key,
        name: 'Fictional catalog validation supplier',
      },
    });
    const batch = await db.batch.create({
      data: {
        batchCode: fixture.key,
        materialCode: fixture.materials[1].code,
        supplierId: supplier.id,
      },
    });
    const send = (overrides: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post('/api/v1/stocktakes')
        .auth(warehouseToken, { type: 'bearer' })
        .send(createInput(overrides));
    await send({ warehouseId: randomUUID() }).expect(400);
    await send({
      lines: [{ materialCode: 'MISSING_' + randomUUID().slice(0, 8) }],
    }).expect(400);
    await send({
      lines: [
        { materialCode: fixture.materials[0].code, batchId: randomUUID() },
      ],
    }).expect(400);
    await send({
      lines: [{ materialCode: fixture.materials[0].code, batchId: batch.id }],
    }).expect(400);
    expect(
      await db.stockTakeNote.count({ where: { stockTakeNumber: fixture.key } }),
    ).toBe(0);
  });

  it('requires a discrepancy reason before submit and rejects approval before pending', async () => {
    const before = await balances();
    const doc = await create();
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(409);
    await counts(
      doc.id,
      doc.lines.map((line: any) => ({
        detailId: line.id,
        actualQuantity: '12.000',
      })),
    ).expect(200);
    const rejected = await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/submit')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(409);
    expect(rejected.body.code).toBe('DISCREPANCY_REASON_REQUIRED');
    const amendment = await counts(doc.id, [
      {
        detailId: doc.lines[0].id,
        actualQuantity: '12.000',
        discrepancyReason: 'Fictional late explanation',
      },
    ]).expect(409);
    expect(amendment.body.code).toBe('ALREADY_COUNTED');
    expect(
      (await db.stockTakeNote.findUniqueOrThrow({ where: { id: doc.id } }))
        .status,
    ).toBe('IN_PROGRESS');
    const explained = await create({
      stockTakeNumber: fixture.key + '_EXPLAINED',
    });
    await counts(
      explained.id,
      explained.lines.map((line: any) => ({
        detailId: line.id,
        actualQuantity: '12.000',
        discrepancyReason: 'Fictional explained difference',
      })),
    ).expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + explained.id + '/submit')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + explained.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(200);
    expect(await balances()).toEqual(before);
  });

  it('serializes concurrent counts so only one request records a detail', async () => {
    const doc = await create();
    const detailId = doc.lines[0].id;
    const before = await balances();
    const movementCount = await db.inventoryTransaction.count();
    const results = await Promise.all([
      counts(doc.id, [{ detailId, actualQuantity: '1.000' }]),
      counts(doc.id, [{ detailId, actualQuantity: '2.000' }]),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(results.find((result) => result.status === 409)!.body.code).toBe(
      'ALREADY_COUNTED',
    );
    const winner = results.find((result) => result.status === 200)!;
    const saved = await db.stockTakeDetail.findUniqueOrThrow({
      where: { id: detailId },
    });
    expect(saved.actualQuantity.toFixed(3)).toBe(
      winner.body.lines.find((line: any) => line.id === detailId)
        .actualQuantity,
    );
    expect(saved.countedById).toBe(actorId);
    expect(
      saved.discrepancyQuantity!.equals(
        saved.actualQuantity.minus(saved.systemQuantity),
      ),
    ).toBe(true);
    expect(await balances()).toEqual(before);
    expect(await db.inventoryTransaction.count()).toBe(movementCount);
  });

  it('rolls back every count and audit value when PostgreSQL fails after the first detail write', async () => {
    const doc = await create();
    const failureId = doc.lines[1].id;
    expect(failureId).toMatch(/^[0-9a-f-]{36}$/);
    const name = 'stocktake_rollback_' + randomUUID().replace(/-/g, '');
    const before = await balances();
    const movementCount = await db.inventoryTransaction.count();
    await db.$executeRawUnsafe(
      `CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id = '${failureId}' AND NEW.is_counted THEN RAISE EXCEPTION 'STOCKTAKE_TEST_FAILURE'; END IF; RETURN NEW; END $$;`,
    );
    try {
      await db.$executeRawUnsafe(
        `CREATE TRIGGER ${name} BEFORE UPDATE ON stock_take_details FOR EACH ROW EXECUTE FUNCTION ${name}();`,
      );
      await counts(
        doc.id,
        doc.lines.map((line: any) => ({
          detailId: line.id,
          actualQuantity: '8.000',
          discrepancyReason: 'Fictional rollback test',
        })),
      ).expect(500);
      const saved = await db.stockTakeDetail.findMany({
        where: { stockTakeId: doc.id },
      });
      expect(
        saved.every(
          (line) =>
            !line.isCounted &&
            line.actualQuantity.isZero() &&
            line.discrepancyQuantity === null &&
            line.countedById === null &&
            line.countedAt === null,
        ),
      ).toBe(true);
      expect(
        (await db.stockTakeNote.findUniqueOrThrow({ where: { id: doc.id } }))
          .status,
      ).toBe('IN_PROGRESS');
      expect(await balances()).toEqual(before);
      expect(await db.inventoryTransaction.count()).toBe(movementCount);
    } finally {
      await db.$executeRawUnsafe(
        `DROP TRIGGER IF EXISTS ${name} ON stock_take_details;`,
      );
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}();`);
    }
  });

  it.each([
    { status: 'IN_PROGRESS', posted: false },
    { status: 'PENDING_APPROVAL', posted: false },
    { status: 'APPROVED', posted: false },
    { status: 'APPROVED', posted: true },
  ])(
    'checks issuance of 200 against posted stock with stocktake $status, debit posted=$posted',
    async ({ status, posted }) => {
      const api = request(app.getHttpServer());
      const warehouseId = fixture.warehouse.id;
      const materialCode = fixture.materials[0].code;
      const balanceKey = {
        warehouseId_materialCode_batchKey: {
          warehouseId,
          materialCode,
          batchKey: '',
        },
      };
      await db.inventory.update({
        where: balanceKey,
        data: { openingStock: '200.000', closingStock: '200.000' },
      });
      const balance = async () =>
        (
          await db.inventory.findUniqueOrThrow({ where: balanceKey })
        ).closingStock!.toFixed(3);
      const movements = () =>
        db.inventoryTransaction.findMany({
          where: { warehouseId, materialCode, batchId: null },
        });

      const doc = await create({ lines: [{ materialCode }] });
      const counted = await counts(doc.id, [
        {
          detailId: doc.lines[0].id,
          actualQuantity: '190.000',
          discrepancyReason: 'Fictional shortage of 10',
        },
      ]).expect(200);
      expect(counted.body.lines[0]).toMatchObject({
        systemQuantity: '200.000',
        actualQuantity: '190.000',
        discrepancyQuantity: '-10.000',
      });
      if (status !== 'IN_PROGRESS') {
        await api
          .post('/api/v1/stocktakes/' + doc.id + '/submit')
          .auth(warehouseToken, { type: 'bearer' })
          .expect(200);
      }
      if (status === 'APPROVED') {
        await api
          .post('/api/v1/stocktakes/' + doc.id + '/approve')
          .auth(generalToken, { type: 'bearer' })
          .expect(200);
      }
      const persisted = await db.stockTakeNote.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect(persisted.status).toBe(status);
      expect(await balance()).toBe('200.000');
      expect(await movements()).toEqual([]);

      const project = await db.projectSite.create({
        data: {
          code: fixture.key,
          name: 'Fictional stocktake project',
          contractNumber: 'TEST_' + fixture.key,
        },
      });
      const recipient = await db.outboundRecipient.create({
        data: { code: fixture.key, name: 'Fictional stocktake recipient' },
      });
      const approveOutbound = async (quantity: string): Promise<string> => {
        const draft = await api
          .post('/api/v1/outbound-vouchers')
          .auth(warehouseToken, { type: 'bearer' })
          .send({
            warehouseId,
            projectId: project.id,
            recipientId: recipient.id,
            issueDate: '2026-11-08',
            lines: [{ materialCode, quantity }],
          })
          .expect(201);
        await api
          .post('/api/v1/outbound-vouchers/' + draft.body.id + '/approve')
          .auth(generalToken, { type: 'bearer' })
          .expect(200);
        return draft.body.id;
      };
      const confirmOutbound = (id: string, token = warehouseToken) =>
        api
          .post('/api/v1/outbound-vouchers/' + id + '/confirm')
          .auth(token, { type: 'bearer' });

      let debitId: string | undefined;
      if (status === 'APPROVED') {
        // Model an independent stock debit through the supported voucher flow.
        // There is no stocktake adjustment posting endpoint in this design.
        debitId = await approveOutbound('10.000');
        if (posted) await confirmOutbound(debitId, directorToken).expect(200);
      }
      const issueId = await approveOutbound('200.000');
      expect(await balance()).toBe(posted ? '190.000' : '200.000');

      if (posted) {
        const rejected = await confirmOutbound(issueId).expect(409);
        expect(rejected.body.code).toBe('INSUFFICIENT_STOCK');
        const voucher = await db.goodsIssueNote.findUniqueOrThrow({
          where: { id: issueId },
        });
        expect(voucher.status).toBe('APPROVED');
      } else {
        await confirmOutbound(issueId).expect(200);
      }

      expect(await balance()).toBe(posted ? '190.000' : '0.000');
      const ledger = await movements();
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({
        sourceType: 'OUTBOUND_VOUCHER',
        sourceId: posted ? debitId : issueId,
        transactionType: 'OUT',
      });
      expect(ledger[0].quantity.toFixed(3)).toBe(posted ? '10.000' : '200.000');
    },
  );

  it('preserves an approved count and allows a new count in the same period', async () => {
    const api = request(app.getHttpServer());
    const materialCode = fixture.materials[0].code;
    const lines = [{ materialCode }];
    const doc = await create({ lines });
    const detailId = doc.lines[0].id;
    await counts(doc.id, [{ detailId, actualQuantity: '10.100' }]).expect(200);
    await api
      .post('/api/v1/stocktakes/' + doc.id + '/submit')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await api
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(200);
    const locked = await counts(
      doc.id,
      [{ detailId, actualQuantity: '5.000' }],
      generalToken,
    ).expect(409);
    expect(locked.body.code).toBe('STOCKTAKE_NOT_EDITABLE');
    const approvedLine = await db.stockTakeDetail.findUniqueOrThrow({
      where: { id: detailId },
    });
    expect(approvedLine.actualQuantity.toFixed(3)).toBe('10.100');

    const next = await create({
      stockTakeNumber: fixture.key + '_NEXT',
      lines,
    });
    expect(next).toMatchObject({
      status: 'IN_PROGRESS',
      stockTakePeriod: doc.stockTakePeriod,
      lines: [{ systemQuantity: '10.100', actualQuantity: null }],
    });
    expect(next.id).not.toBe(doc.id);
  });
});
