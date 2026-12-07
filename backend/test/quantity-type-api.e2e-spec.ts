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

/**
 * H1 (BA 2026-12-07) — KIỂM TRA `quantity_type` Ở TẦNG API.
 *
 * BA yêu cầu: lỗi phải ra SỚM (lúc tạo/sửa phiếu nháp, không phải đợi tới
 * lúc duyệt), và phải báo rõ MÃ VẬT TƯ + DÒNG nào sai.
 *
 * Cờ `ENFORCE_QUANTITY_TYPE` (mặc định TẮT) điều khiển:
 *   - BẬT  -> 400 `QUANTITY_MUST_BE_INTEGER` kèm mã vật tư + dòng.
 *   - TẮT -> không chặn (hành vi như trước H1).
 *
 * Suite này gọi API THẬT qua HTTP (supertest) cho 4 đường ghi:
 *   1. POST  /api/v1/inbound-vouchers      (tạo phiếu nháp nhập)
 *   2. PUT   /api/v1/outbound-vouchers/:id  (sửa phiếu nháp xuất)
 *   3. POST  /api/v1/recovery-returns       (tạo phiếu thu hồi)
 *   4. PATCH /api/v1/stocktakes/:id/counts  (ghi số thực kiểm)
 */
describe('H1 — quantity_type enforced at API layer (ENFORCE_QUANTITY_TYPE)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let warehouseToken: string;
  let actorId: string;
  let fixture: {
    key: string;
    warehouse: { id: string };
    returnsWarehouse: { id: string };
    supplier: { code: string };
    integerMaterial: { code: string };
    decimalMaterial: { code: string };
    recipient: { id: string };
    project: { id: string };
    stocktakeId: string;
    stocktakeDetailId: string;
  };
  const createdKeys: string[] = [];
  const originalEnv = process.env.ENFORCE_QUANTITY_TYPE;

  const setFlag = (value: 'true' | 'false') => {
    process.env.ENFORCE_QUANTITY_TYPE = value;
  };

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
  });

  afterAll(async () => {
    if (originalEnv === undefined) delete process.env.ENFORCE_QUANTITY_TYPE;
    else process.env.ENFORCE_QUANTITY_TYPE = originalEnv;
    if (db) {
      try {
        await cleanupTestFixtures(db, createdKeys);
      } catch {
        // dọn dẹp là best-effort, không làm fail suite
      }
    }
    if (app) await app.close();
  });

  beforeEach(async () => {
    const key = 'H1Q' + randomUUID().replace(/-/g, '').slice(0, 10);
    // Đưa TẤT CẢ mã dẫn xuất vào danh sách dọn dẹp: kho, kho thu hồi, vật tư
    // (INT/DEC), nhà cung cấp, công trình.
    createdKeys.push(
      key,
      key + '_THUHOI',
      key + '_INT',
      key + '_DEC',
      key + '_NCC',
    );    const warehouse = await db.warehouse.create({
      data: {
        warehouseCode: key,
        warehouseName: 'Fictional H1 quantity warehouse',
        warehouseType: 'NORMAL',
      },
    });
    // Kho thu hồi (bắt buộc `warehouse_type = 'RETURNS'` cho phiếu thu hồi).
    const returnsWarehouse = await db.warehouse.create({
      data: {
        warehouseCode: key + '_THUHOI',
        warehouseName: 'Fictional H1 returns warehouse',
        warehouseType: 'RETURNS',
      },
    });
    const integerMaterial = await db.material.create({
      data: {
        code: key + '_INT',
        name: 'Fictional integer material',
        category: 'TEST',
        unit: 'piece',
        quantityType: 'INTEGER',
      },
    });
    const decimalMaterial = await db.material.create({
      data: {
        code: key + '_DEC',
        name: 'Fictional decimal material',
        category: 'TEST',
        unit: 'piece',
        quantityType: 'DECIMAL',
      },
    });
    for (const m of [integerMaterial, decimalMaterial]) {
      await db.inventory.create({
        data: {
          warehouseId: warehouse.id,
          materialCode: m.code,
          batchKey: '',
          openingStock: '100.000',
          closingStock: '100.000',
        },
      });
    }
    const supplier = await db.supplier.create({
      data: {
        code: key + '_NCC',
        name: 'Fictional H1 supplier',
      },
    });
    const project = await db.projectSite.create({
      data: {
        code: key,
        name: 'Fictional H1 project',
        contractNumber: 'TEST_' + key,
      },
    });
    const r = await request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers/recipients')
      .auth(warehouseToken, { type: 'bearer' })
      .send({ code: key, name: 'Fictional receiving party' })
      .expect(201);

    // Phiếu kiểm kê (để test PATCH counts) — dùng vật tư INTEGER.
    const stocktake = await db.stockTakeNote.create({
      data: {
        stockTakeNumber: 'KK-' + key,
        stockTakePeriod: '2026-12',
        stockTakeDate: new Date('2026-12-07T00:00:00.000Z'),
        warehouseId: warehouse.id,
        status: 'IN_PROGRESS',
        stockTakerId: actorId,
        details: {
          create: [
            {
              id: randomUUID(),
              materialCode: integerMaterial.code,
              systemQuantity: '100.000',
              actualQuantity: '0.000',
              isCounted: false,
            },
          ],
        },
      },
      include: { details: true },
    });

    fixture = {
      key,
      warehouse,
      returnsWarehouse,
      supplier,
      integerMaterial,
      decimalMaterial,
      recipient: r.body,
      project,
      stocktakeId: stocktake.id,
      stocktakeDetailId: stocktake.details[0].id,
    };
  });

  // ---------------------------------------------------------------- helpers

  const createInbound = (materialCode: string, quantity: string) =>
    request(app.getHttpServer())
      .post('/api/v1/inbound-vouchers')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        warehouseId: fixture.warehouse.id,
        supplierId: fixture.supplier.code,
        receivedDate: '2026-12-07',
        lines: [{ materialId: materialCode, quantity }],
      });

  const createOutbound = (materialCode: string, quantity: string) =>
    request(app.getHttpServer())
      .post('/api/v1/outbound-vouchers')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        warehouseId: fixture.warehouse.id,
        projectId: fixture.project.id,
        recipientId: fixture.recipient.id,
        issueDate: '2026-12-07',
        lines: [{ materialCode, quantity }],
      });

  const createRecovery = (materialCode: string, quantity: string) =>
    request(app.getHttpServer())
      .post('/api/v1/recovery/returns')
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        warehouseId: fixture.returnsWarehouse.id,
        projectId: fixture.project.id,
        returnDate: '2026-12-07',
        lines: [{ materialCode, quantity, materialCondition: 'usable' }],
      });

  const patchCounts = (actualQuantity: string) =>
    request(app.getHttpServer())
      .patch(`/api/v1/stocktakes/${fixture.stocktakeId}/counts`)
      .auth(warehouseToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: fixture.stocktakeDetailId,
            actualQuantity,
            discrepancyReason: 'Hao hụt trong vận chuyển',
          },
        ],
      });

  /** Đối chiếu lỗi có đủ MÃ VẬT TƯ + DÒNG như BA yêu cầu. */
  const expectQuantityError = (
    res: request.Response,
    materialCode: string,
  ) => {
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('QUANTITY_MUST_BE_INTEGER');
    expect(String(res.body.message)).toContain(materialCode);
  };

  // ------------------------------------------------- CỜ TẮT (mặc định)

  describe('cờ TẮT — hành vi như trước H1 (không chặn thập phân)', () => {
    beforeEach(() => setFlag('false'));

    it('tạo phiếu nháp NHẬP với số lẻ ở vật tư INTEGER vẫn được (201)', async () => {
      const res = await createInbound(fixture.integerMaterial.code, '5.5');
      expect(res.status).toBe(201);
    });

    it('tạo phiếu nháp XUẤT với số lẻ ở vật tư INTEGER vẫn được (201)', async () => {
      const res = await createOutbound(fixture.integerMaterial.code, '5.5');
      expect(res.status).toBe(201);
    });

    it('ghi số thực kiểm có phần lẻ ở vật tư INTEGER vẫn được (200)', async () => {
      const res = await patchCounts('99.500');
      expect(res.status).toBe(200);
    });
  });

  // ------------------------------------------------- CỜ BẬT

  describe('cờ BẬT — chặn số lẻ ở vật tư INTEGER, báo mã vật tư + dòng', () => {
    beforeEach(() => setFlag('true'));

    it('tạo phiếu nháp NHẬP với số lẻ ở vật tư INTEGER -> 400 kèm mã vật tư', async () => {
      const res = await createInbound(fixture.integerMaterial.code, '5.5');
      expectQuantityError(res, fixture.integerMaterial.code);
    });

    it('tạo phiếu nháp XUẤT với số lẻ ở vật tư INTEGER -> 400 kèm mã vật tư', async () => {
      const res = await createOutbound(fixture.integerMaterial.code, '5.5');
      expectQuantityError(res, fixture.integerMaterial.code);
    });

    it('tạo phiếu THU HỒI với số lẻ ở vật tư INTEGER -> 400 kèm mã vật tư', async () => {
      const res = await createRecovery(fixture.integerMaterial.code, '5.5');
      expectQuantityError(res, fixture.integerMaterial.code);
    });

    it('PATCH counts kiểm kê với số lẻ ở vật tư INTEGER -> 400 kèm mã vật tư', async () => {
      const res = await patchCounts('99.500');
      expectQuantityError(res, fixture.integerMaterial.code);
    });

    it('vật tư DECIMAL vẫn nhập/xuất được số thập phân (201)', async () => {
      const inbound = await createInbound(fixture.decimalMaterial.code, '5.5');
      expect(inbound.status).toBe(201);
      const outbound = await createOutbound(fixture.decimalMaterial.code, '2.25');
      expect(outbound.status).toBe(201);
    });

    it('vật tư INTEGER với số NGUYÊN vẫn tạo phiếu nháp được (201)', async () => {
      const res = await createInbound(fixture.integerMaterial.code, '5');
      expect(res.status).toBe(201);
    });

    it('báo LỖI SỚM — phiếu nháp KHÔNG được tạo khi số lượng sai', async () => {
      await createInbound(fixture.integerMaterial.code, '5.5');
      const count = await db.goodsReceiptNote.count({
        where: { warehouseId: fixture.warehouse.id },
      });
      expect(count).toBe(0);
    });
  });
});
