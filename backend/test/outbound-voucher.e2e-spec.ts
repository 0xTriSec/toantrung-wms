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
  // Khoá/mã vật tư test đã tạo -> dọn trong afterAll để lần chạy sau không
  // còn sót dữ liệu rác trong DB test.
  const createdKeys: string[] = [];
  beforeAll(async () => {
    const url = assertSafeTestDatabaseUrl(
      process.env.OUTBOUND_TEST_DATABASE_URL ||
        process.env.MASTER_DATA_TEST_DATABASE_URL,
      'OUTBOUND_TEST_DATABASE_URL (hoặc MASTER_DATA_TEST_DATABASE_URL)',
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
    // Dọn dữ liệu test TRƯỚC khi đóng app: kho "Fictional test warehouse",
    // vật tư/lô/nhà cung cấp/công trình và bút toán sổ cái tạo ở beforeEach
    // không được sót lại trong DB test.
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
    const key = 'TV4E_' + randomUUID().replace(/-/g, '').slice(0, 12);
    createdKeys.push(key);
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
  const voucherInput = (quantity: string) => ({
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
  });
  const create = async (
    quantity = '10.000',
    extra: Record<string, unknown> = {},
  ) => {
    const r = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers')
      .auth(warehouseToken, { type: 'bearer' })
      .send({ ...voucherInput(quantity), ...extra })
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
  const reject = (id: string, token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/' + id + '/reject')
      .auth(token, { type: 'bearer' })
      .send(body);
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
    const doc = await create();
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
    await approve(doc.id, warehouseToken).expect(403);
    await approve(doc.id).expect(200);
    const approved = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect(approved.approvalDigest).toHaveLength(64);
    // BA 2026-11-28: Giám đốc có `outbound:confirm` nên tự xác nhận được phiếu đã duyệt.
    await confirm(doc.id, directorToken).expect(200);
    await confirm(doc.id).expect(200);
    expect(await balance()).toBe('90.000');
    expect(
      await db.inventoryTransaction.count({
        where: { sourceType: 'OUTBOUND_VOUCHER', sourceId: doc.id },
      }),
    ).toBe(1);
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
  it('lets only the director reject a draft, requires a reason and notifies the accountants', async () => {
    const doc = await create();
    const reason = 'Số lượng xuất vượt quá biên bản kiểm kê';
    // Kế toán tổng hợp KHÔNG có `outbound:reject` -> 403.
    await reject(doc.id, generalToken, { rejectReason: reason, version: 1 }).expect(403);
    await reject(doc.id, directorToken, { rejectReason: reason, version: 1 }).expect(200);
    const rejected = await db.goodsIssueNote.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectedReason).toBe(reason);
    // Lý do rỗng / quá ngắn bị chặn ở tầng validation.
    const doc2 = await create();
    await reject(doc2.id, directorToken, { rejectReason: 'abc', version: 1 }).expect(400);
    // Phiếu đã từ chối thì không duyệt/xác nhận lại được.
    await approve(doc.id, directorToken).expect(409);
    await confirm(doc.id, directorToken).expect(409);
    // Chuông nhận thông báo: 1 bản ghi cho KTT + 1 bản ghi cho KHO.
    const notifications = await db.internalNotification.findMany({
      where: { entityId: doc.id },
    });
    expect(notifications).toHaveLength(2);
    expect(
      notifications.map((n) => n.recipientRole).sort(),
    ).toEqual(['GENERAL_ACCOUNTANT', 'WAREHOUSE_ACCOUNTANT']);
    for (const n of notifications) {
      expect(n.type).toBe('OUTBOUND_REJECTED');
      expect(n.reason).toBe(reason);
      expect(n.status).toBe('UNREAD');
    }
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

  describe('outbound audit transaction rollback', () => {
    type Voucher = { id: string; version: number };
    type AuditAction =
      | 'OUTBOUND_CREATE'
      | 'OUTBOUND_UPDATE'
      | 'OUTBOUND_APPROVE'
      | 'OUTBOUND_CANCEL';

    const rejectAudit = async (
      action: AuditAction,
      write: () => PromiseLike<request.Response>,
    ) => {
      const warehouseId = fixture.warehouse.id as string;
      expect(warehouseId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      const name = 'outbound_audit_failure_' + randomUUID().replace(/-/g, '');
      try {
        // The trigger can see this test's header even on the create transaction.
        await db.$executeRawUnsafe(`
          CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF NEW.entity = 'outbound-voucher' AND NEW.action = TG_ARGV[0]
              AND EXISTS (
                SELECT 1 FROM goods_issue_notes
                WHERE id::text = NEW.entity_id AND warehouse_id::text = TG_ARGV[1]
              )
            THEN
              RAISE EXCEPTION 'Fictional outbound audit failure';
            END IF;
            RETURN NEW;
          END $$;
        `);
        await db.$executeRawUnsafe(`
          CREATE TRIGGER ${name} BEFORE INSERT ON audit_logs FOR EACH ROW
          EXECUTE FUNCTION ${name}('${action}', '${warehouseId}');
        `);
        return await write();
      } finally {
        await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON audit_logs`);
        await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
      }
    };

    const persistedVoucher = (id: string) =>
      db.goodsIssueNote.findUniqueOrThrow({
        where: { id },
        include: { details: { orderBy: { id: 'asc' } } },
      });
    const movementCount = () =>
      db.inventoryTransaction.count({
        where: { warehouseId: fixture.warehouse.id, transactionType: 'OUT' },
      });
    const auditCount = (action: AuditAction, id: string) =>
      db.auditLog.count({
        where: { action, entity: 'outbound-voucher', entityId: id },
      });

    it('returns an error and creates no voucher when OUTBOUND_CREATE audit is rejected', async () => {
      const result = await rejectAudit('OUTBOUND_CREATE', () =>
        request(app.getHttpServer())
          .post('/api/v1/outbound-vouchers')
          .auth(warehouseToken, { type: 'bearer' })
          .send(voucherInput('10.125')),
      );

      expect({
        httpStatus: result.status,
        documents: await db.goodsIssueNote.count({
          where: { warehouseId: fixture.warehouse.id },
        }),
        movements: await movementCount(),
        balance: await balance(),
      }).toEqual({
        httpStatus: 500,
        documents: 0,
        movements: 0,
        balance: '100.000',
      });

      const retried = await create('10.125');
      expect(await auditCount('OUTBOUND_CREATE', retried.id)).toBe(1);
    });

    it.each([
      {
        action: 'OUTBOUND_UPDATE',
        status: 'DRAFT',
        write: (doc: Voucher) =>
          request(app.getHttpServer())
            .put('/api/v1/outbound-vouchers/' + doc.id)
            .auth(warehouseToken, { type: 'bearer' })
            .send({ ...voucherInput('15.125'), version: doc.version }),
      },
      {
        action: 'OUTBOUND_APPROVE',
        status: 'APPROVED',
        write: (doc: Voucher) => approve(doc.id),
      },
      {
        action: 'OUTBOUND_CANCEL',
        status: 'CANCELLED',
        write: (doc: Voucher) =>
          request(app.getHttpServer())
            .post('/api/v1/outbound-vouchers/' + doc.id + '/cancel')
            .auth(warehouseToken, { type: 'bearer' })
            .send({ cancelReason: 'Fixture cancellation', version: doc.version }),
      },
    ] as const)(
      'returns an error and preserves the voucher when $action audit is rejected',
      async ({ action, status, write }) => {
        const doc = await create();
        const before = await persistedVoucher(doc.id);

        const result = await rejectAudit(action, () => write(doc));
        expect({
          httpStatus: result.status,
          voucher: await persistedVoucher(doc.id),
          auditEntries: await auditCount(action, doc.id),
          movements: await movementCount(),
          balance: await balance(),
        }).toEqual({
          httpStatus: 500,
          voucher: before,
          auditEntries: 0,
          movements: 0,
          balance: '100.000',
        });

        const retried = await write(doc).expect(200);
        expect(retried.body.status).toBe(status);
        expect(retried.body.version).toBe(before.version + 1);
        expect(await auditCount(action, doc.id)).toBe(1);
      },
    );
  });
});
