/**
 * KIỂM CHỨNG BỔ SUNG — Kịch bản C (mục 3): kiểm kê và thu hồi chạy SONG SONG
 * trên cùng (kho, vật tư). Kiểm tra:
 *  - 2 request đồng thời không làm tồn âm / mất cân bằng sổ cái.
 *  - Đối chiếu inventories vs SUM(sổ cái) sau khi cả 2 ghi.
 */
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

describe('AUDIT — Kịch bản C: kiểm kê + thu hồi SONG SONG', () => {
  let app: INestApplication;
  let db: PrismaService;
  let warehouseToken: string;
  let stockToken: string;
  let warehouseId: string;
  let returnsWarehouseId: string;
  let supplierId: string;
  let recipientId: string;
  let projectId: string;
  let materialA = '';
  const createdKeys: string[] = [];

  const key = () => {
    const k = 'AUDC_' + randomUUID().replace(/-/g, '').slice(0, 12);
    createdKeys.push(k);
    return k;
  };

  beforeAll(async () => {
    const url = assertSafeTestDatabaseUrl(
      process.env.STOCKTAKE_SYNC_TEST_DATABASE_URL ||
        process.env.STOCKTAKE_TEST_DATABASE_URL,
      'STOCKTAKE_SYNC_TEST_DATABASE_URL (hoặc STOCKTAKE_TEST_DATABASE_URL)',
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
    warehouseToken = (await login('ketoantonghop01')).accessToken;
    stockToken = (await login('ketoankho01')).accessToken;
  });

  afterAll(async () => {
    if (db) {
      try {
        await db.projectSite.updateMany({
          where: { contractNumber: { startsWith: 'HD-AUDIT-' } },
          data: { contractNumber: '' },
        });
        await db.$executeRawUnsafe(
          `DELETE FROM inventory_transactions WHERE material_code LIKE 'AUDC\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM stock_take_details
           WHERE stock_take_id IN (
             SELECT id FROM stock_take_notes WHERE stock_take_number LIKE 'AUDC\\_%'
           )`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM stock_take_notes WHERE stock_take_number LIKE 'AUDC\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_issue_details WHERE material_code LIKE 'AUDC\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_issue_notes
           WHERE id NOT IN (SELECT issue_id FROM inventory_transactions WHERE issue_id IS NOT NULL)`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_receipt_details WHERE material_code LIKE 'AUDC\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_receipt_notes
           WHERE id NOT IN (SELECT receipt_id FROM inventory_transactions WHERE receipt_id IS NOT NULL)`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM material_return_details WHERE material_code LIKE 'AUDC\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM material_returns
           WHERE id NOT IN (SELECT return_id FROM inventory_transactions WHERE return_id IS NOT NULL)`,
        );
        await db.inventory.deleteMany({
          where: { materialCode: { startsWith: 'AUDC_' } },
        });
        await db.material.deleteMany({
          where: { code: { startsWith: 'AUDC_' } },
        });
        await cleanupTestFixtures(db, createdKeys);
      } catch {
        /* best-effort */
      }
    }
    if (app) await app.close();
  });

  beforeEach(async () => {
    const k = key();
    materialA = k + '_A';
    warehouseId = (
      await db.warehouse.findUniqueOrThrow({ where: { warehouseCode: 'KCTY' } })
    ).id;
    returnsWarehouseId = (
      await db.warehouse.findUniqueOrThrow({
        where: { warehouseCode: 'THUHOI' },
      })
    ).id;
    supplierId = (await db.supplier.findFirstOrThrow()).code;
    recipientId = (await db.outboundRecipient.findFirstOrThrow()).id;
    const project = await db.projectSite.findFirstOrThrow({
      where: { isActive: true },
    });
    projectId = project.id;
    await db.projectSite.update({
      where: { id: project.id },
      data: { contractNumber: 'HD-AUDIT-' + k },
    });
    await db.material.create({
      data: {
        code: materialA,
        name: 'Fictional audit concurrent material',
        category: 'TEST',
        unit: 'piece',
      },
    });
  });

  const api = () => request(app.getHttpServer());

  it('KỊCH BẢN C: duyệt kiểm kê và tạo phiếu thu hồi chạy SONG SONG → không tồn âm, sổ cái khớp', async () => {
    // Chuẩn bị: nhập 200
    const receipt = await api()
      .post('/api/v1/inbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        warehouseId,
        receivedDate: '2026-12-06',
        supplierId,
        lines: [
          { materialId: materialA, quantity: '200', unitPrice: '1000' },
        ],
      })
      .expect(201);
    await api()
      .post(`/api/v1/inbound-vouchers/${receipt.body.id}/confirm`)
      .auth(stockToken, { type: 'bearer' })
      .send({ version: receipt.body.version ?? 1 })
      .expect(200);

    // Xuất 100 (để có công trình/vật tư đã đưa đi) → tồn 100
    const issue = await api()
      .post('/api/v1/outbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        recipientId,
        issueDate: '2026-12-06',
        warehouseId,
        projectId,
        lines: [{ materialCode: materialA, quantity: '100' }],
      })
      .expect(201);
    await api()
      .post(`/api/v1/outbound-vouchers/${issue.body.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/outbound-vouchers/${issue.body.id}/confirm`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);

    // Tạo đợt kiểm kê (đếm 90 → delta -10) và ĐỒNG THỜI tạo phiếu thu hồi 100
    const st = await api()
      .post('/api/v1/stocktakes')
      .auth(stockToken, { type: 'bearer' })
      .send({
        warehouseId,
        stockTakeNumber: key(),
        stockTakePeriod: 'AUDIT',
        stockTakeDate: '2026-12-06',
        lines: [{ materialCode: materialA }],
      })
      .expect(201);
    await api()
      .patch(`/api/v1/stocktakes/${st.body.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: st.body.lines[0].id,
            actualQuantity: '90',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${st.body.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);

    // SONG SONG: duyệt kiểm kê + tạo phiếu thu hồi
    const [approveRes, returnRes] = await Promise.all([
      api()
        .post(`/api/v1/stocktakes/${st.body.id}/approve`)
        .auth(warehouseToken, { type: 'bearer' }),
      api()
        .post('/api/v1/recovery/returns')
        .auth(stockToken, { type: 'bearer' })
        .send({
          projectId,
          warehouseId: returnsWarehouseId,
          returnDate: '2026-12-06',
          note: 'Fictional audit concurrent return',
          lines: [
            { materialCode: materialA, quantity: '100', materialCondition: 'usable' },
          ],
        }),
    ]);
    // Ghi lại mã lệnh để báo cáo (không assert cứng vì thứ tự có thể đổi).
    expect([200, 409]).toContain(approveRes.status);
    expect([201, 400, 409]).toContain(returnRes.status);

    // Bất biến quan trọng: KHÔNG có tồn âm ở bất kỳ kho nào.
    const negative = await db.$queryRaw<Array<{ warehouse_id: string; material_code: string; closing_stock: string }>>`
      SELECT warehouse_id, material_code, closing_stock::text
      FROM inventories
      WHERE closing_stock < 0
    `;
    expect(negative).toEqual([]);

    // Sổ cái khớp inventories trên TOÀN DB (bao gồm cả kho thu hồi).
    const mismatches = await db.$queryRaw<
      Array<{
        warehouse_id: string;
        material_code: string;
        closing_stock: string;
        ledger_balance: string;
      }>
    >`
      WITH ledger AS (
        SELECT
          t.warehouse_id,
          t.material_code,
          COALESCE(t.batch_id, '') AS batch_key,
          SUM(
            CASE
              WHEN t.transaction_type IN ('IN', 'RETURN') THEN t.quantity
              WHEN t.transaction_type IN ('OUT', 'REVERSE_IN') THEN -t.quantity
              ELSE 0
            END
          ) AS net
        FROM inventory_transactions t
        GROUP BY t.warehouse_id, t.material_code, COALESCE(t.batch_id, '')
      )
      SELECT
        i.warehouse_id,
        i.material_code,
        i.closing_stock::text AS closing_stock,
        COALESCE(l.net, 0)::text AS ledger_balance
      FROM inventories i
      LEFT JOIN ledger l
        ON l.warehouse_id = i.warehouse_id
        AND l.material_code = i.material_code
        AND l.batch_key = i.batch_key
      WHERE i.closing_stock <> COALESCE(l.net, 0)
      LIMIT 50
    `;
    expect(mismatches).toEqual([]);
  });
});
