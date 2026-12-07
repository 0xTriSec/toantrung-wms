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

/**
 * BA 2026-12-06 — V4: hồi quy chuỗi KIỂM KÊ -> XUẤT KHO.
 *
 * Kịch bản (đúng như báo cáo BA):
 *   tồn 200 -> kiểm kê đếm 190 -> ghi nguyên nhân -> gửi duyệt -> duyệt
 *   -> tồn phải là 190
 *   -> xuất 200 bị 409 INSUFFICIENT_STOCK
 *   -> xuất 190 được.
 *
 * Trước quyết định BA này, duyệt kiểm kê KHÔNG ghi sổ nên tồn vẫn là 200
 * và phiếu xuất 200 vẫn hợp lệ — đây chính là lỗi mà BA phản ánh.
 */
describe('Stocktake -> Outbound hồi quy (BA 2026-12-06)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let core: InventoryCoreService;
  let warehouseToken: string;
  let generalToken: string;
  let actorId: string;
  let fixture: any;
  const createdKeys: string[] = [];

  const OPENING = '200.000';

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
  }, 60000);

  afterAll(async () => {
    if (db) {
      try {
        await cleanupTestFixtures(db, createdKeys);
      } catch {
        /* dọn là best-effort */
      }
    }
    if (app) await app.close();
  });

  beforeEach(async () => {
    const key = 'V4_' + randomUUID().replace(/-/g, '').slice(0, 12);
    createdKeys.push(key);
    const warehouse = await db.warehouse.create({
      data: {
        warehouseCode: key,
        warehouseName: 'Fictional V4 warehouse',
        warehouseType: 'NORMAL',
      },
    });
    const material = await db.material.create({
      data: {
        code: key,
        name: 'Fictional V4 material',
        category: 'TEST',
        unit: 'piece',
      },
    });
    const project = await db.projectSite.create({
      data: {
        code: key,
        name: 'Fictional V4 project',
        contractNumber: 'TEST_' + key,
      },
    });
    // Đối tượng nhận phải tạo qua API (module outbound kiểm tra isActive).
    const recipientRes = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/recipients')
      .auth(warehouseToken, { type: 'bearer' })
      .send({ code: key, name: 'Fictional V4 receiving party' })
      .expect(201);
    const recipient = recipientRes.body;
    fixture = { key, warehouse, material, project, recipient };
    // Tồn đầu kỳ 200 (ghi qua InventoryCoreService để có bút toán có ngày).
    await db.$transaction((tx) =>
      core.postInbound(
        { context: tx },
        {
          sourceType: 'GOODS_RECEIPT',
          sourceId: key,
          warehouseId: warehouse.id,
          transactionDate: '2026-12-01',
          performedById: actorId,
          lines: [
            {
              lineKey: '1',
              materialId: material.code,
              lotId: null,
              quantity: OPENING,
            },
          ],
        },
      ),
    );
  });

  const balance = async () =>
    (
      await db.inventory.findUniqueOrThrow({
        where: {
          warehouseId_materialCode_batchKey: {
            warehouseId: fixture.warehouse.id,
            materialCode: fixture.material.code,
            batchKey: '',
          },
        },
        select: { closingStock: true },
      })
    ).closingStock!.toFixed(3);

  it('V4: duyệt 200 -> 190 giữ tồn 190; xuất 200 bị 409 INSUFFICIENT_STOCK; xuất 190 được', async () => {
    expect(await balance()).toBe('200.000');

    // 1) Tạo đợt kiểm kê (chụp tồn 200).
    const created = (
      await request(app.getHttpServer())
        .post('/api/v1/stocktakes')
        .auth(warehouseToken, { type: 'bearer' })
        .send({
          warehouseId: fixture.warehouse.id,
          stockTakeNumber: fixture.key,
          stockTakePeriod: '2026-12',
          stockTakeDate: '2026-12-06',
          lines: [{ materialCode: fixture.material.code }],
        })
        .expect(201)
    ).body;
    expect(created.lines[0].systemQuantity).toBe('200.000');

    // 2) Kiểm đếm 190 + nguyên nhân giải trình.
    await request(app.getHttpServer())
      .patch('/api/v1/stocktakes/' + created.id + '/counts')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: created.lines[0].id,
            actualQuantity: '190.000',
            discrepancyReason: 'Fictional V4 hao hụt',
          },
        ],
      })
      .expect(200);

    // 3) Gửi duyệt -> 4) Duyệt.
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + created.id + '/submit')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + created.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(200);

    // 5) Tồn phải bằng số thực kiểm = 190.
    expect(await balance()).toBe('190.000');

    // 6) Bút toán điều chỉnh phải truy vết được về phiếu kiểm kê gốc.
    const movements = await db.inventoryTransaction.findMany({
      where: { sourceType: 'STOCKTAKE_ADJUSTMENT', sourceId: created.id },
    });
    expect(movements.length).toBe(1);
    expect(movements[0].transactionType).toBe('OUT');
    expect(movements[0].quantity.toFixed(3)).toBe('10.000');

    // 7) Tạo phiếu xuất 200 -> xác nhận phải bị 409 INSUFFICIENT_STOCK.
    // Lưu ý: hàm trả về Response đã await (supertest `.expect()` chỉ dùng được
    // trên đối tượng Test chưa await), nên ta kiểm tra status thủ công.
    const outbound = async (quantity: string) => {
      const draft = await request(app.getHttpServer())
        .post('/api/v1/outbound-vouchers')
        .auth(warehouseToken, { type: 'bearer' })
        .send({
          warehouseId: fixture.warehouse.id,
          projectId: fixture.project.id,
          recipientId: fixture.recipient.id,
          issueDate: '2026-12-06',
          lines: [
            {
              materialCode: fixture.material.code,
              quantity,
            },
          ],
        });
      if (draft.status !== 201)
        throw new Error(
          `Tao phieu xuat that bai (${draft.status}): ${JSON.stringify(draft.body)}`,
        );
      const created2 = draft.body;
      const approveRes = await request(app.getHttpServer())
        .post('/api/v1/outbound-vouchers/' + created2.id + '/approve')
        .auth(generalToken, { type: 'bearer' });
      if (approveRes.status !== 200)
        throw new Error(
          `Duyet phieu xuat that bai (${approveRes.status}): ${JSON.stringify(approveRes.body)}`,
        );
      return request(app.getHttpServer())
        .post('/api/v1/outbound-vouchers/' + created2.id + '/confirm')
        .auth(warehouseToken, { type: 'bearer' });
    };

    const blocked = await outbound('200.000');
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('INSUFFICIENT_STOCK');
    // Tồn KHÔNG đổi sau khi bị chặn.
    expect(await balance()).toBe('190.000');

    // 8) Xuất 190 (đúng tồn) -> thành công, tồn về 0.
    const issued = await outbound('190.000');
    expect(issued.status).toBe(200);
    expect(await balance()).toBe('0.000');
  });

  it('V4: chưa duyệt thì tồn chưa chốt — xuất vẫn theo tồn hệ thống (không chặn thêm)', async () => {
    // Đợt đã đếm nhưng CHƯA duyệt -> tồn hệ thống vẫn 200.
    const created = (
      await request(app.getHttpServer())
        .post('/api/v1/stocktakes')
        .auth(warehouseToken, { type: 'bearer' })
        .send({
          warehouseId: fixture.warehouse.id,
          stockTakeNumber: fixture.key + '_PENDING',
          stockTakePeriod: '2026-12',
          stockTakeDate: '2026-12-06',
          lines: [{ materialCode: fixture.material.code }],
        })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .patch('/api/v1/stocktakes/' + created.id + '/counts')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: created.lines[0].id,
            actualQuantity: '190.000',
            discrepancyReason: 'Fictional V4 pending reason',
          },
        ],
      })
      .expect(200);
    expect(await balance()).toBe('200.000');
  });
});
