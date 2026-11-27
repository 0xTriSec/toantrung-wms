import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma.service';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';

import { InventoryCoreService } from '../src/modules/inventory-core';

describe('Outbound PostgreSQL + AppModule + JWT (real adapters)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let core: InventoryCoreService;
  let warehouseToken: string;
  let generalToken: string;
  let directorToken: string;
  let salesToken: string;
  let actorId: string;
  let fixture: any;
  beforeAll(async () => {
    const url =
      process.env.OUTBOUND_TEST_DATABASE_URL ||
      process.env.MASTER_DATA_TEST_DATABASE_URL;
    if (
      process.env.NODE_ENV !== 'test' ||
      !url ||
      !new URL(url).pathname.endsWith('_test')
    )
      throw new Error(
        'Explicit dedicated PostgreSQL test configuration required',
      );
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
    core = app.get(InventoryCoreService);
    const login = async (username: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username, password: 'Password123' })
        .expect(200);
      return r.body;
    };
    const w = await login('ketoankho01');
    warehouseToken = w.accessToken;
    actorId = w.user.id;
    generalToken = (await login('ketoantonghop01')).accessToken;
    directorToken = (await login('giamdoc01')).accessToken;
    salesToken = (await login('kinhdoanh01')).accessToken;
  });
  afterAll(async () => {
    if (app) await app.close();
  });
  beforeEach(async () => {
    const key = 'TV4E_' + randomUUID().replace(/-/g, '').slice(0, 12);
    const warehouse = await db.warehouse.create({
      data: {
        warehouseCode: key,
        warehouseName: 'Fictional test warehouse',
        warehouseType: 'NORMAL',
      },
    });
    const material = await db.material.create({
      data: {
        code: key,
        name: 'Fictional test material',
        category: 'TEST',
        unit: 'piece',
      },
    });
    const supplier = await db.supplier.create({
      data: { code: key, name: 'Fictional test supplier' },
    });
    const batch = await db.batch.create({
      data: {
        batchCode: key,
        materialCode: material.code,
        supplierId: supplier.id,
      },
    });
    const project = await db.projectSite.create({
      data: {
        code: key,
        name: 'Fictional test project',
        contractNumber: 'TEST_' + key,
      },
    });
    const r = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/recipients')
      .auth(warehouseToken, { type: 'bearer' })
      .send({ code: key, name: 'Fictional receiving party' })
      .expect(201);
    fixture = { warehouse, material, batch, project, recipient: r.body, key };
    await db.$transaction((tx) =>
      core.postInbound(
        { context: tx },
        {
          sourceType: 'GOODS_RECEIPT',
          sourceId: key,
          warehouseId: warehouse.id,
          transactionDate: '2026-11-08',
          performedById: actorId,
          lines: [
            {
              lineKey: '1',
              materialId: material.code,
              lotId: batch.id,
              quantity: '100.000',
            },
          ],
        },
      ),
    );
  });
  const create = async (
    quantity = '10.000',
    extra: Record<string, unknown> = {},
  ) => {
    const r = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        warehouseId: fixture.warehouse.id,
        projectId: fixture.project.id,
        recipientId: fixture.recipient.id,
        issueDate: '2026-11-08',
        lines: [
          {
            materialCode: fixture.material.code,
            batchId: fixture.batch.id,
            quantity,
          },
        ],
        ...extra,
      })
      .expect(201);
    return r.body;
  };
  const approve = (id: string, token = generalToken) =>
    request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/' + id + '/approve')
      .auth(token, { type: 'bearer' });
  const confirm = (id: string, token = warehouseToken) =>
    request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/' + id + '/confirm')
      .auth(token, { type: 'bearer' });
  const postLegacyIssue = (id: string) =>
    db.$transaction((tx) =>
      core.postOutbound(
        { context: tx },
        {
          sourceType: 'GOODS_ISSUE',
          sourceId: id,
          warehouseId: fixture.warehouse.id,
          projectId: fixture.project.id,
          transactionDate: '2026-11-08',
          performedById: actorId,
          lines: [
            {
              lineKey: 'legacy:issue-line',
              materialId: fixture.material.code,
              lotId: fixture.batch.id,
              quantity: '10.000',
            },
          ],
        },
      ),
    );
  const balance = async () =>
    (
      await db.inventory.findUniqueOrThrow({
        where: {
          warehouseId_materialCode_batchKey: {
            warehouseId: fixture.warehouse.id,
            materialCode: fixture.material.code,
            batchKey: fixture.batch.id,
          },
        },
      })
    ).closingStock!.toFixed(3);
  it('persists draft, reads it and confirms after dual approval (general or director)', async () => {
    const doc = await create('10.125');
    const source = { sourceType: 'OUTBOUND_VOUCHER', sourceId: doc.id };
    expect(
      (await db.goodsIssueNote.findUniqueOrThrow({ where: { id: doc.id } }))
        .status,
    ).toBe('DRAFT');
    await request(app.getHttpServer())
      .get('/api/v1/outbound-vouchers/' + doc.id)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await confirm(doc.id).expect(409);
    expect(await balance()).toBe('100.000');
    expect(await db.inventoryTransaction.count({ where: source })).toBe(0);
    await approve(doc.id, warehouseToken).expect(403);
    await approve(doc.id).expect(200);
    const approved = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect(approved.approvalDigest).toHaveLength(64);
    expect(await balance()).toBe('100.000');
    expect(await db.inventoryTransaction.count({ where: source })).toBe(0);
    await confirm(doc.id, directorToken).expect(403);
    await confirm(doc.id).expect(200);
    await confirm(doc.id).expect(200);
    expect(await balance()).toBe('89.875');
    const movements = await db.inventoryTransaction.findMany({ where: source });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      sourceLineKey: doc.lines[0].id,
      issueId: doc.id,
      transactionType: 'OUT',
      warehouseId: fixture.warehouse.id,
      materialCode: fixture.material.code,
      batchId: fixture.batch.id,
      projectId: fixture.project.id,
      performedById: actorId,
    });
    expect(movements[0].quantity.toFixed(3)).toBe('10.125');
    expect(movements[0].transactionDate).toEqual(
      new Date('2026-11-08T00:00:00.000Z'),
    );
  });
  it('allows director with outbound:approve to approve a draft (song duyệt)', async () => {
    const doc = await create();
    await approve(doc.id, directorToken).expect(200);
    const approved = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvalDigest).toHaveLength(64);
    await confirm(doc.id).expect(200);
    expect(await balance()).toBe('90.000');
  });
  it('allows self-approval for authorized approvers (FULL QUYỀN KTT/GĐ 2026-11-18)', async () => {
    const selfDocRes = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers')
      .auth(generalToken, { type: 'bearer' })
      .send({
        warehouseId: fixture.warehouse.id,
        projectId: fixture.project.id,
        recipientId: fixture.recipient.id,
        issueDate: '2026-11-08',
        lines: [
          {
            materialCode: fixture.material.code,
            batchId: fixture.batch.id,
            quantity: '10.000',
          },
        ],
      })
      .expect(201);
    await approve(selfDocRes.body.id, generalToken).expect(200);
  });
  it('serializes two confirmations of one document without duplicate posting', async () => {
    const doc = await create();
    await approve(doc.id).expect(200);
    const results = await Promise.all([confirm(doc.id), confirm(doc.id)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await balance()).toBe('90.000');
    expect(
      await db.inventoryTransaction.count({ where: { sourceId: doc.id } }),
    ).toBe(1);
  });
  it('does not post a second movement for an approved voucher with a legacy issue movement', async () => {
    const doc = await create();
    await approve(doc.id).expect(200);
    await postLegacyIssue(doc.id);

    const result = await confirm(doc.id);
    const persisted = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect({
      httpStatus: result.status,
      balance: await balance(),
      ledgerRows: await db.inventoryTransaction.count({
        where: { issueId: doc.id },
      }),
      documentStatus: persisted.status,
    }).toEqual({
      httpStatus: 409,
      balance: '90.000',
      ledgerRows: 1,
      documentStatus: 'APPROVED',
    });
    expect(result.body.code).toBe('OUTBOUND_ALREADY_POSTED');
  });
  it('does not cancel an approved voucher with a legacy issue movement', async () => {
    const doc = await create();
    const approved = await approve(doc.id).expect(200);
    await postLegacyIssue(doc.id);

    const result = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/' + doc.id + '/cancel')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        cancelReason: 'Fixture cancellation',
        version: approved.body.version,
      });
    const persisted = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect({
      httpStatus: result.status,
      balance: await balance(),
      documentStatus: persisted.status,
    }).toEqual({
      httpStatus: 409,
      balance: '90.000',
      documentStatus: 'APPROVED',
    });
    expect(result.body.code).toBe('OUTBOUND_ALREADY_POSTED');
  });
  it('does not permit two different documents to overdraw one balance', async () => {
    const a = await create('60.000'),
      b = await create('60.000');
    await approve(a.id).expect(200);
    await approve(b.id).expect(200);
    const results = await Promise.all([confirm(a.id), confirm(b.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await balance()).toBe('40.000');
  });
  it('rolls back movement and balance if persistence fails after Core posting', async () => {
    const doc = await create();
    await approve(doc.id).expect(200);
    const name = 'tv4_fail_' + randomUUID().replace(/-/g, '');
    await db.$executeRawUnsafe(
      `CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.warehouse_id = '${fixture.warehouse.id}' AND NEW.status = 'CONFIRMED' THEN RAISE EXCEPTION 'TV4 forced failure'; END IF; RETURN NEW; END $$;`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER ${name} BEFORE UPDATE ON goods_issue_notes FOR EACH ROW EXECUTE FUNCTION ${name}();`,
    );
    try {
      await confirm(doc.id).expect(500);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER ${name} ON goods_issue_notes`);
      await db.$executeRawUnsafe(`DROP FUNCTION ${name}()`);
    }
    expect(await balance()).toBe('100.000');
    expect(
      await db.inventoryTransaction.count({ where: { sourceId: doc.id } }),
    ).toBe(0);
    expect(
      (await db.goodsIssueNote.findUniqueOrThrow({ where: { id: doc.id } }))
        .status,
    ).toBe('APPROVED');
  });
  it('reports a failed confirm audit and rolls back the posting before allowing a retry', async () => {
    const doc = await create();
    expect(doc.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    await approve(doc.id).expect(200);
    const name = 'tv4_audit_fail_' + randomUUID().replace(/-/g, '');
    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.entity_id = '${doc.id}' AND NEW.action = 'OUTBOUND_CONFIRM' THEN
            RAISE EXCEPTION 'TV4 forced audit failure';
          END IF;
          RETURN NEW;
        END;
        $$;
      `);
      await db.$executeRawUnsafe(
        `CREATE TRIGGER ${name} BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ${name}();`,
      );
      const result = await confirm(doc.id);
      const persisted = await db.goodsIssueNote.findUniqueOrThrow({
        where: { id: doc.id },
      });
      expect({
        httpStatus: result.status,
        balance: await balance(),
        ledgerRows: await db.inventoryTransaction.count({
          where: { issueId: doc.id },
        }),
        documentStatus: persisted.status,
      }).toEqual({
        httpStatus: 500,
        balance: '100.000',
        ledgerRows: 0,
        documentStatus: 'APPROVED',
      });
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON audit_logs`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
    }
    await confirm(doc.id).expect(200);
    expect(await balance()).toBe('90.000');
  });
  it('rejects insufficient balance without partial movement', async () => {
    const doc = await create('101.000');
    await approve(doc.id).expect(200);
    await confirm(doc.id).expect(409);
    expect(await balance()).toBe('100.000');
    expect(
      await db.inventoryTransaction.count({ where: { sourceId: doc.id } }),
    ).toBe(0);
  });
  it('rejects changed approved content and inactive recipients', async () => {
    const doc = await create();
    await approve(doc.id).expect(200);
    await db.goodsIssueDetail.update({
      where: { id: doc.lines[0].id },
      data: { quantity: '11.000' },
    });
    await confirm(doc.id).expect(409);
    expect(await balance()).toBe('100.000');
    const next = await create();
    await approve(next.id).expect(200);
    await db.outboundRecipient.update({
      where: { id: fixture.recipient.id },
      data: { isActive: false },
    });
    await confirm(next.id).expect(409);
  });
  it('rejects invalid recipient, material, lot, project and client approval claims', async () => {
    const data = {
      warehouseId: fixture.warehouse.id,
      recipientId: fixture.recipient.id,
      issueDate: '2026-11-08',
      projectId: fixture.project.id,
      lines: [
        {
          materialCode: fixture.material.code,
          batchId: fixture.batch.id,
          quantity: '1',
        },
      ],
    };
    for (const extra of [
      { recipientId: randomUUID() },
      { projectId: randomUUID() },
      { warehouseId: randomUUID() },
      { approvedById: actorId },
      { lines: [{ materialCode: 'MISSING', quantity: '1' }] },
      {
        lines: [
          {
            materialCode: fixture.material.code,
            batchId: randomUUID(),
            quantity: '1',
          },
        ],
      },
      { lines: [{ materialCode: fixture.material.code, quantity: '0' }] },
    ]) {
      await request(app.getHttpServer())
        .post('/api/v1/outbound-vouchers')
        .auth(warehouseToken, { type: 'bearer' })
        .send({ ...data, ...extra })
        .expect(400);
    }
    await request(app.getHttpServer())
      .get('/api/v1/outbound-vouchers')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers')
      .auth(salesToken, { type: 'bearer' })
      .send(data)
      .expect(403);
  });
  it('requires a contract-linked project before general accountant can approve', async () => {
    await db.projectSite.update({
      where: { id: fixture.project.id },
      data: { contractNumber: null },
    });
    const doc = await create();
    await approve(doc.id).expect(409);
    await confirm(doc.id).expect(409);
  });
});
