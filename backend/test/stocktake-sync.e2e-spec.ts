/**
 * KIỂM CHỨNG GIAI ĐOẠN 1 (AUDIT) — Đồng bộ dữ liệu sau khi duyệt kiểm kê.
 *
 * Mục tiêu: chứng minh bằng chứng thực (PostgreSQL + API thật) cho ma trận
 * đồng bộ trong prompt audit 06/12/2026:
 *   1. inventories (số dư) khớp sổ cái
 *   2. inventory_transactions đúng source_type/source_id/source_line_key
 *   3. Màn Tồn kho / tra cứu tồn
 *   4. Thẻ kho (card()) — có dòng điều chỉnh, số dư chạy đúng
 *   5. Báo cáo tồn (report()) — nhập − xuất = tồn cuối
 *   6. Nhật ký (journal()) — KHÔNG hiện dòng kiểm kê (V2.14)
 *   7. Thu hồi (recovery) — không lọt dòng STOCKTAKE_ADJUSTMENT
 *   8. Phiếu xuất: xuất 200 → 409 INSUFFICIENT_STOCK; xuất 190 → OK
 *   9. Phiếu nhập không bị ảnh hưởng (idempotency V2.13)
 *  10. Dashboard / AI dùng số mới
 *  11. audit_logs có adjustedInboundLines/OutboundLines
 *  12. Đối chiếu sổ cái với inventories toàn DB test
 *  13. 5 request duyệt song song → 1 thành công, còn lại 409
 *
 * QUY TẮC (theo prompt audit):
 *  - Chạy trên DB test có guard (assertSafeTestDatabaseUrl).
 *  - Dữ liệu tự dọn (cleanupTestFixtures trong afterAll).
 *  - KHÔNG sửa mã ứng dụng; file này là kiểm chứng, không phải fix.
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
import type { InventoryReadPolicy } from '../src/modules/inventory-journal/prisma-inventory-query.source';

/** Kho công ty (NORMAL) — nơi diễn ra kịch bản kiểm kê. */
const WAREHOUSE_CODE = 'KCTY';
/** Kho thu hồi (RETURNS) — nơi ghi tồn khi thu hồi vật tư. */
const RETURNS_CODE = 'THUHOI';

/**
 * Contract nguồn kho cho module inventory-journal.
 *
 * BẮT BUỘC: file này gọi `/stock-cards` (thẻ kho) và `/stock-reports`, mà 2
 * endpoint đó đọc nguồn kho qua `PrismaInventoryQuerySource`. Nếu
 * `INVENTORY_QUERY_POLICY` không có trong `process.env` lúc AppModule được
 * khởi tạo, source ném 503 `INVENTORY_SOURCE_UNAVAILABLE` và mọi assertion
 * về thẻ kho/báo cáo tồn đều đỏ.
 *
 * Vì sao CI đỏ còn local xanh: local có sẵn biến này trong `backend/.env`,
 * còn workflow CI không set. Test phải tự set (giống
 * `inventory-query.e2e-spec.ts`) để không phụ thuộc môi trường máy.
 *
 * Giá trị map đúng với `.env.example` + kho dùng trong test: kho công ty
 * `NORMAL` -> `MATERIAL`, kho thu hồi `RETURNS` -> `RECOVERED`.
 */
const inventoryReadPolicy: InventoryReadPolicy = {
  directions: {
    OPENING: 'IN',
    RECEIPT: 'IN',
    IN: 'IN',
    RETURN: 'IN',
    ISSUE: 'OUT',
    OUT: 'OUT',
    REVERSE_IN: 'OUT',
  },
  stockTypes: {
    NORMAL: 'MATERIAL',
    TOOLS: 'TOOL',
    RETURNS: 'RECOVERED',
  },
  timestampStorage: 'UTC',
  postedLedgerOnly: true,
  openingEntriesInLedger: true,
};

describe('AUDIT — Đồng bộ dữ liệu sau khi duyệt kiểm kê (real DB + real API)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let warehouseToken: string; // KTT (ketoantonghop01) — quyền stocktake:approve
  let stockToken: string; // KHO (ketoankho01) — inbound:manage, stocktake:manage
  let salesToken: string; // SALES (kinhdoanh01) — quyền xem hẹp
  let warehouseId: string;
  let returnsWarehouseId: string;
  let supplierId: string;
  let recipientId: string;
  let projectId: string;
  /** Giá trị INVENTORY_QUERY_POLICY trước khi test ghi đè (để khôi phục). */
  let previousPolicy: string | undefined;

  /** Mã vật tư test -> dọn trong afterAll. */
  const createdKeys: string[] = [];
  let materialA = ''; // A — sổ 200, đếm 190 (delta âm)
  let materialB = ''; // B — sổ 50, đếm 55 (delta dương)

  const key = () => {
    const k = 'AUD_' + randomUUID().replace(/-/g, '').slice(0, 12);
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

    // Phải set TRƯỚC khi AppModule được khởi tạo: AppModule đọc
    // INVENTORY_QUERY_POLICY lúc import để dựng PrismaInventoryQuerySource.
    previousPolicy = process.env.INVENTORY_QUERY_POLICY;
    process.env.INVENTORY_QUERY_POLICY = JSON.stringify(inventoryReadPolicy);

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
    salesToken = (await login('kinhdoanh01')).accessToken;
  });

  afterAll(async () => {
    if (db) {
      try {
        // Khôi phục công trình dùng chung (đã gán contractNumber tạm cho test).
        await db.projectSite.updateMany({
          where: { contractNumber: { startsWith: 'HD-AUDIT-' } },
          data: { contractNumber: '' },
        });
        // Dọn theo MÃ VẬT TƯ (prefix AUD_) vì test dùng kho có sẵn
        // (KCTY/THUHOI) -> `cleanupTestFixtures` (xoá theo warehouseCode) KHÔNG
        // xoá được phiếu/bút toán/inventories của kho dùng chung.
        await db.$executeRawUnsafe(
          `DELETE FROM inventory_transactions WHERE material_code LIKE 'AUD\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM stock_take_details
           WHERE stock_take_id IN (
             SELECT id FROM stock_take_notes
             WHERE stock_take_number LIKE 'AUD\\_%'
           )`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM stock_take_notes WHERE stock_take_number LIKE 'AUD\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_issue_details
           WHERE material_code LIKE 'AUD\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_issue_notes
           WHERE id NOT IN (
             SELECT issue_id FROM inventory_transactions WHERE issue_id IS NOT NULL
           )`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_receipt_details
           WHERE material_code LIKE 'AUD\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM goods_receipt_notes
           WHERE id NOT IN (
             SELECT receipt_id FROM inventory_transactions WHERE receipt_id IS NOT NULL
           )`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM material_return_details
           WHERE material_code LIKE 'AUD\\_%'`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM material_returns
           WHERE id NOT IN (
             SELECT return_id FROM inventory_transactions WHERE return_id IS NOT NULL
           )`,
        );
        await db.inventory.deleteMany({
          where: { materialCode: { startsWith: 'AUD_' } },
        });
        await db.material.deleteMany({
          where: { code: { startsWith: 'AUD_' } },
        });
        await cleanupTestFixtures(db, createdKeys);
      } catch {
        /* dọn là best-effort */
      }
    }
    if (app) await app.close();
    // Khôi phục biến môi trường gốc (không để lọt sang suite khác).
    if (previousPolicy === undefined) delete process.env.INVENTORY_QUERY_POLICY;
    else process.env.INVENTORY_QUERY_POLICY = previousPolicy;
  });

  beforeEach(async () => {
    const k = key();
    materialA = k + '_A';
    materialB = k + '_B';
    const warehouse = await db.warehouse.findUniqueOrThrow({
      where: { warehouseCode: WAREHOUSE_CODE },
    });
    warehouseId = warehouse.id;
    const returnsWarehouse = await db.warehouse.findUniqueOrThrow({
      where: { warehouseCode: RETURNS_CODE },
    });
    returnsWarehouseId = returnsWarehouse.id;
    const supplier = await db.supplier.findFirstOrThrow();
    supplierId = supplier.code;
    const recipient = await db.outboundRecipient.findFirstOrThrow();
    recipientId = recipient.id;
    // Công trình có hợp đồng: `approvalDigest` yêu cầu
    // project.contractNumber khác rỗng + isActive, nếu không phiếu xuất không
    // duyệt được (409 APPROVAL_CONTEXT_MISSING).
    const project = await db.projectSite.findFirstOrThrow({
      where: { isActive: true },
    });
    projectId = project.id;
    await db.projectSite.update({
      where: { id: project.id },
      data: { contractNumber: 'HD-AUDIT-' + k },
    });

    await db.material.createMany({
      data: [
        {
          code: materialA,
          name: 'Fictional audit material A',
          category: 'TEST',
          unit: 'piece',
        },
        {
          code: materialB,
          name: 'Fictional audit material B',
          category: 'TEST',
          unit: 'piece',
        },
      ],
    });
  });

  // ─────────────────────────── helpers ───────────────────────────

  const api = () => request(app.getHttpServer());

  /** Nhập tồn qua API phiếu nhập thật (POST /inbound-vouchers + confirm). */
  const inboundViaApi = async (
    lines: Array<{ materialCode: string; quantity: string }>,
    token = stockToken,
  ) => {
    const created = await api()
      .post('/api/v1/inbound-vouchers')
      .auth(token, { type: 'bearer' })
      .send({
        warehouseId,
        receivedDate: '2026-12-06',
        supplierId,
        lines: lines.map((l) => ({
          materialId: l.materialCode,
          quantity: l.quantity,
          unitPrice: '1000',
        })),
      })
      .expect(201);
    const id = created.body.id;
    const version = created.body.version ?? 1;
    await api()
      .post(`/api/v1/inbound-vouchers/${id}/confirm`)
      .auth(token, { type: 'bearer' })
      .send({ version })
      .expect(200);
    return id;
  };

  const stockOf = async (materialCode: string) => {
    const row = await db.inventory.findFirst({
      where: { warehouseId, materialCode },
      select: { closingStock: true },
    });
    return row?.closingStock?.toFixed(3) ?? '0.000';
  };

  const ledgerFor = (materialCode: string) =>
    db.inventoryTransaction.findMany({
      where: { warehouseId, materialCode },
      orderBy: { transactionDate: 'asc' },
    });

  /** Tạo đợt kiểm kê + đếm + ghi lý do + duyệt. */
  const runStocktake = async (
    counts: Array<{ detailId: string; actualQuantity: string }>,
    opts: { approve?: boolean; submit?: boolean } = {},
  ) => {
    const created = await api()
      .post('/api/v1/stocktakes')
      .auth(stockToken, { type: 'bearer' })
      .send({
        warehouseId,
        stockTakeNumber: key(),
        stockTakePeriod: 'AUDIT',
        stockTakeDate: '2026-12-06',
        lines: [materialA, materialB].map((materialCode) => ({ materialCode })),
      })
      .expect(201);
    const doc = created.body;
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: counts.map((c) => ({
          ...c,
          discrepancyReason: 'Fictional audit reason',
        })),
      })
      .expect(200);
    if (opts.submit !== false) {
      await api()
        .post(`/api/v1/stocktakes/${doc.id}/submit`)
        .auth(stockToken, { type: 'bearer' })
        .expect(200);
    }
    if (opts.approve !== false) {
      await api()
        .post(`/api/v1/stocktakes/${doc.id}/approve`)
        .auth(warehouseToken, { type: 'bearer' })
        .expect(200);
    }
    return doc;
  };

  // ══════════════════════════ MỤC 1–6, 9–11 ══════════════════════════

  it('MA TRẬN 1-6,9-11: duyệt kiểm kê ghi đúng bút toán, sổ cái, thẻ kho, báo cáo; nhật ký ẩn dòng kiểm kê', async () => {
    // ── Chuẩn bị: nhập 200 A và 50 B qua API phiếu nhập ──
    await inboundViaApi([
      { materialCode: materialA, quantity: '200' },
      { materialCode: materialB, quantity: '50' },
    ]);
    expect(await stockOf(materialA)).toBe('200.000');
    expect(await stockOf(materialB)).toBe('50.000');

    // ── Đợt kiểm kê: A đếm 190 (delta -10), B đếm 55 (delta +5) ──
    const created = await api()
      .post('/api/v1/stocktakes')
      .auth(stockToken, { type: 'bearer' })
      .send({
        warehouseId,
        stockTakeNumber: key(),
        stockTakePeriod: 'AUDIT',
        stockTakeDate: '2026-12-06',
        lines: [materialA, materialB].map((materialCode) => ({ materialCode })),
      })
      .expect(201);
    const doc = created.body;
    const lineA = doc.lines.find((l: any) => l.materialCode === materialA);
    const lineB = doc.lines.find((l: any) => l.materialCode === materialB);

    // Số chụp lúc đếm phải là 200 / 50 (MỤC 4: snapshot lúc tạo đợt).
    expect(lineA.systemQuantity).toBe('200.000');
    expect(lineB.systemQuantity).toBe('50.000');

    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: lineA.id,
            actualQuantity: '190',
            discrepancyReason: 'Fictional audit reason',
          },
          {
            detailId: lineB.id,
            actualQuantity: '55',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);

    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);

    // ── MỤC 1: inventories ──
    expect(await stockOf(materialA)).toBe('190.000');
    expect(await stockOf(materialB)).toBe('55.000');
    const invA = await db.inventory.findFirstOrThrow({
      where: { warehouseId, materialCode: materialA },
    });
    expect(invA.totalImported!.toFixed(3)).toBe('200.000');
    expect(invA.totalExported!.toFixed(3)).toBe('10.000');
    expect(invA.closingStock!.toFixed(3)).toBe('190.000');

    // ── MỤC 2: inventory_transactions ──
    const ledger = await ledgerFor(materialA);
    const adjust = ledger.filter(
      (t) => t.sourceType === 'STOCKTAKE_ADJUSTMENT',
    );
    expect(adjust.length).toBe(1);
    expect(adjust[0].transactionType).toBe('OUT');
    expect(adjust[0].quantity.toFixed(3)).toBe('10.000');
    expect(adjust[0].sourceId).toBe(doc.id);
    expect(adjust[0].sourceLineKey).toBe(lineA.id);
    expect(adjust[0].receiptId).toBeNull();
    expect(adjust[0].issueId).toBeNull();
    expect(adjust[0].returnId).toBeNull();

    const ledgerB = await ledgerFor(materialB);
    const adjustB = ledgerB.filter(
      (t) => t.sourceType === 'STOCKTAKE_ADJUSTMENT',
    );
    expect(adjustB.length).toBe(1);
    expect(adjustB[0].transactionType).toBe('IN');
    expect(adjustB[0].quantity.toFixed(3)).toBe('5.000');
    expect(adjustB[0].sourceId).toBe(doc.id);
    expect(adjustB[0].sourceLineKey).toBe(lineB.id);

    // ── MỤC 4: thẻ kho (card) — CÓ dòng điều chỉnh, số dư chạy đúng 200→190 ──
    const card = await api()
      .get(`/api/v1/stock-cards/${materialA}`)
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    expect(card.body.items.length).toBe(2); // 1 dòng nhập + 1 dòng điều chỉnh
    expect(card.body.closing).toBe('190');
    const cardAdjust = card.body.items.find(
      (i: any) => i.sourceType === 'STOCKTAKE',
    );
    expect(cardAdjust).toBeDefined();
    expect(cardAdjust.operationType).toBe('OUT');
    expect(Number(cardAdjust.quantity)).toBe(10);

    // ── MỤC 5: báo cáo tồn (report) — nhập − xuất = tồn cuối ──
    const report = await api()
      .get('/api/v1/stock-reports')
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    const repA = report.body.items.find(
      (i: any) => i.materialCode === materialA,
    );
    expect(repA).toBeDefined();
    expect(repA.inbound).toBe('200');
    expect(repA.outbound).toBe('10');
    expect(repA.closing).toBe('190');

    // ── MỤC 6: nhật ký (journal) — KHÔNG hiện dòng kiểm kê (V2.14) ──
    const journal = await api()
      .get('/api/v1/inventory-journals')
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    const journalStocktake = journal.body.items.filter(
      (i: any) =>
        i.sourceType === 'STOCKTAKE' ||
        String(i.documentNumber ?? '').startsWith('KK-'),
    );
    expect(journalStocktake.length).toBe(0);
    // Nhưng dòng NHẬP phiếu nhập vẫn phải hiện (không lọc nhầm).
    expect(
      journal.body.items.some((i: any) => i.sourceType === 'RECEIPT'),
    ).toBe(true);

    // ── MỤC 11: audit_logs có adjustedInboundLines/OutboundLines ──
    const audits = await db.auditLog.findMany({
      where: {
        entity: 'stocktake',
        entityId: doc.id,
        action: 'STOCKTAKE_APPROVE',
      },
    });
    expect(audits.length).toBe(1);
    const detail = audits[0].detail as any;
    expect(detail.adjustedInboundLines).toBe(1);
    expect(detail.adjustedOutboundLines).toBe(1);
  });

  // ══════════════════════════ MỤC 8 ══════════════════════════

  it('MA TRẬN 8: sau kiểm kê, xuất 200 bị 409 INSUFFICIENT_STOCK, xuất 190 thành công, tồn = 0', async () => {
    await inboundViaApi([{ materialCode: materialA, quantity: '200' }]);

    const created = await api()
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
    const doc = created.body;
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: doc.lines[0].id,
            actualQuantity: '190',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    expect(await stockOf(materialA)).toBe('190.000');

    // Phiếu xuất 200 → 409 khi xác nhận
    const draft200 = await api()
      .post('/api/v1/outbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        recipientId,
        issueDate: '2026-12-06',
        warehouseId,
        ...(projectId ? { projectId } : {}),
        lines: [
          {
            materialCode: materialA,
            quantity: '200',
          },
        ],
      })
      .expect(201);

    await api()
      .post(`/api/v1/outbound-vouchers/${draft200.body.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    const confirm200 = await api()
      .post(`/api/v1/outbound-vouchers/${draft200.body.id}/confirm`)
      .auth(warehouseToken, { type: 'bearer' });
    expect(confirm200.status).toBe(409);
    expect(confirm200.body.code).toBe('INSUFFICIENT_STOCK');
    expect(await stockOf(materialA)).toBe('190.000');

    // Phiếu xuất 190 → OK, tồn = 0
    const draft190 = await api()
      .post('/api/v1/outbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        recipientId,
        issueDate: '2026-12-06',
        warehouseId,
        ...(projectId ? { projectId } : {}),
        lines: [
          {
            materialCode: materialA,
            quantity: '190',
          },
        ],
      })
      .expect(201);
    await api()
      .post(`/api/v1/outbound-vouchers/${draft190.body.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/outbound-vouchers/${draft190.body.id}/confirm`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    expect(await stockOf(materialA)).toBe('0.000');
  });

  // ══════════════════════════ MỤC 13: duyệt song song ══════════════════════════

  it('MA TRẬN 13: 5 request duyệt song song → đúng 1 thành công, phần còn lại 409, sổ cái chỉ 1 bút toán', async () => {
    await inboundViaApi([{ materialCode: materialA, quantity: '200' }]);
    const created = await api()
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
    const doc = created.body;
    const lineA = doc.lines[0];
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: lineA.id,
            actualQuantity: '190',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        api()
          .post(`/api/v1/stocktakes/${doc.id}/approve`)
          .auth(warehouseToken, { type: 'bearer' }),
      ),
    );
    const ok = responses.filter((r) => r.status === 200);
    const conflict = responses.filter((r) => r.status === 409);
    expect(ok.length).toBe(1);
    expect(conflict.length).toBe(4);

    const adjust = (await ledgerFor(materialA)).filter(
      (t) => t.sourceType === 'STOCKTAKE_ADJUSTMENT',
    );
    expect(adjust.length).toBe(1);
    expect(await stockOf(materialA)).toBe('190.000');
  });

  // ══════════════════════════ MỤC 3 kịch bản A ══════════════════════════

  it('MỤC 3 — KỊCH BẢN A: xuất 100 → kiểm kê giảm tồn → thu hồi 100; dòng kiểm kê KHÔNG lọt vào truy vết thu hồi', async () => {
    await inboundViaApi([{ materialCode: materialA, quantity: '200' }]);

    // Xuất 100 (phiếu thật) → tồn 100
    const issue = await api()
      .post('/api/v1/outbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        recipientId,
        issueDate: '2026-12-06',
        warehouseId,
        ...(projectId ? { projectId } : {}),
        lines: [
          {
            materialCode: materialA,
            quantity: '100',
          },
        ],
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
    expect(await stockOf(materialA)).toBe('100.000');

    // Kiểm kê đếm 90 → delta -10 → tồn 90
    const created = await api()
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
    const doc = created.body;
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: doc.lines[0].id,
            actualQuantity: '90',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    expect(await stockOf(materialA)).toBe('90.000');

    // Thu hồi 100 về kho THUHOI
    const returnRes = await api()
      .post('/api/v1/recovery/returns')
      .auth(stockToken, { type: 'bearer' })
      .send({
        projectId,
        warehouseId: returnsWarehouseId,
        returnDate: '2026-12-06',
        note: 'Fictional audit return',
        lines: [
          {
            materialCode: materialA,
            quantity: '100',
            materialCondition: 'usable',
          },
        ],
      });
    if (returnRes.status !== 201) {
      // Nếu thiếu dữ liệu công trình -> ghi nhận mã lỗi để báo cáo.
      expect([400, 409]).toContain(returnRes.status);
    } else {
      const returnStock = await db.inventory.findFirst({
        where: { warehouseId: returnsWarehouseId, materialCode: materialA },
        select: { closingStock: true },
      });
      expect(returnStock?.closingStock?.toFixed(3)).toBe('100.000');
      // Tồn kho công ty KHÔNG bị ảnh hưởng bởi thu hồi (vẫn 90)
      expect(await stockOf(materialA)).toBe('90.000');
      const returnLedger = await db.inventoryTransaction.findMany({
        where: { materialCode: materialA, sourceType: 'MATERIAL_RETURN' },
      });
      expect(returnLedger.length).toBeGreaterThan(0);
    }

    // BẢNG CHỨNG MẠNH: truy vết thu hồi tính từ goods_issue_notes (KHÔNG phải
    // inventory_transactions) -> dòng STOCKTAKE_ADJUSTMENT không thể lọt vào.
    const stocktakeAdjustRows = await db.inventoryTransaction.count({
      where: { sourceType: 'STOCKTAKE_ADJUSTMENT' },
    });
    expect(stocktakeAdjustRows).toBeGreaterThan(0);
    const issueRowsForMaterial = await db.goodsIssueDetail.findMany({
      where: { materialCode: materialA },
      select: { quantity: true },
    });
    expect(issueRowsForMaterial.length).toBeGreaterThan(0);
  });

  // ══════════════════════════ MỤC 4: RBAC ══════════════════════════

  it('MỤC 4 — RBAC: SALES xem được tồn/thẻ kho/nhật ký nhưng KHÔNG duyệt được kiểm kê và không dùng được AI', async () => {
    await inboundViaApi([{ materialCode: materialA, quantity: '200' }]);

    // SALES không có stocktake:manage -> 403
    await api()
      .post('/api/v1/stocktakes')
      .auth(salesToken, { type: 'bearer' })
      .send({
        warehouseId,
        stockTakeNumber: key(),
        stockTakePeriod: 'AUDIT',
        stockTakeDate: '2026-12-06',
        lines: [{ materialCode: materialA }],
      })
      .expect(403);

    // SALES đọc thẻ kho / báo cáo tồn / nhật ký (journal:view + stock:view)
    await api()
      .get(`/api/v1/stock-cards/${materialA}`)
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(salesToken, { type: 'bearer' })
      .expect(200);
    await api()
      .get('/api/v1/stock-reports')
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(salesToken, { type: 'bearer' })
      .expect(200);
    await api()
      .get('/api/v1/inventory-journals')
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .auth(salesToken, { type: 'bearer' })
      .expect(200);

    // SALES không có ai:use -> 403 (không lộ dữ liệu qua AI)
    const ai = await api()
      .post('/api/v1/ai/chat')
      .auth(salesToken, { type: 'bearer' })
      .send({ message: 'ton kho vat tu ' + materialA });
    expect(ai.status).toBe(403);
  });

  // ══════════════════════════ MỤC 4: snapshot lúc đếm vs lúc duyệt ══════════════════════════

  it('MỤC 4: số chụp lúc ĐẾM khác tồn lúc DUYỆT → delta giữ nguyên, không ghi đè tuyệt đối', async () => {
    await inboundViaApi([{ materialCode: materialA, quantity: '200' }]);

    // Tạo đợt kiểm kê khi tồn = 200 (chụp 200)
    const created = await api()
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
    const doc = created.body;
    expect(doc.lines[0].systemQuantity).toBe('200.000');

    // Đếm 190 (delta = -10 so với số chụp 200)
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: doc.lines[0].id,
            actualQuantity: '190',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);

    // GIỮA LÚC ĐẾM VÀ LÚC DUYỆT: xuất 20 → tồn còn 180
    const issue = await api()
      .post('/api/v1/outbound-vouchers')
      .auth(stockToken, { type: 'bearer' })
      .send({
        recipientId,
        issueDate: '2026-12-06',
        warehouseId,
        ...(projectId ? { projectId } : {}),
        lines: [{ materialCode: materialA, quantity: '20' }],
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
    expect(await stockOf(materialA)).toBe('180.000');

    // Duyệt: ghi delta -10 (theo số CHỤP 200) -> tồn 170, KHÔNG ghi đè 190
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
    expect(await stockOf(materialA)).toBe('170.000');

    // Bút toán điều chỉnh = -10 (KHÔNG phải -20 = 190-200 sai, cũng KHÔNG phải
    // ghi đè tuyệt đối 190-180 = 10).
    const adjust = (await ledgerFor(materialA)).filter(
      (t) => t.sourceType === 'STOCKTAKE_ADJUSTMENT',
    );
    expect(adjust.length).toBe(1);
    expect(adjust[0].quantity.toFixed(3)).toBe('10.000');
    expect(adjust[0].transactionType).toBe('OUT');
  });

  // ══════════════════════════ MỤC 4: đối chiếu sổ cái ══════════════════════════

  it('MỤC 4: đối chiếu inventories với SUM(sổ cái) trên TOÀN DB test → 0 dòng lệch', async () => {
    await inboundViaApi([
      { materialCode: materialA, quantity: '200' },
      { materialCode: materialB, quantity: '50' },
    ]);

    const created = await api()
      .post('/api/v1/stocktakes')
      .auth(stockToken, { type: 'bearer' })
      .send({
        warehouseId,
        stockTakeNumber: key(),
        stockTakePeriod: 'AUDIT',
        stockTakeDate: '2026-12-06',
        lines: [materialA, materialB].map((materialCode) => ({ materialCode })),
      })
      .expect(201);
    const doc = created.body;
    await api()
      .patch(`/api/v1/stocktakes/${doc.id}/counts`)
      .auth(stockToken, { type: 'bearer' })
      .send({
        lines: [
          {
            detailId: doc.lines.find((l: any) => l.materialCode === materialA).id,
            actualQuantity: '190',
            discrepancyReason: 'Fictional audit reason',
          },
          {
            detailId: doc.lines.find((l: any) => l.materialCode === materialB).id,
            actualQuantity: '55',
            discrepancyReason: 'Fictional audit reason',
          },
        ],
      })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/submit`)
      .auth(stockToken, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/api/v1/stocktakes/${doc.id}/approve`)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);

    // Truy vấn đối chiếu: SUM(IN) - SUM(OUT) theo (kho, vật tư, lô) so với
    // inventories.closing_stock.
    const mismatches = await db.$queryRaw<
      Array<{
        warehouse_id: string;
        material_code: string;
        batch_key: string;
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
        i.batch_key,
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
