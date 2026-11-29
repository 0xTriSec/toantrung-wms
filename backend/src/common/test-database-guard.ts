/**
 * Guard bắt buộc cho MỌI test tích hợp PostgreSQL.
 *
 * VÌ SAO CẦN FILE NÀY (sự cố 2026-11-29):
 *   `backend/test/stocktake.e2e-spec.ts` và `backend/test/outbound-voucher.e2e-spec.ts`
 *   tạo dữ liệu test ảo (kho "Fictional ...", vật tư "Fictional ...", và
 *   `inventories.opening_stock = 10.100`) nhưng KHÔNG dọn lại. Khi chạy với
 *   `*_TEST_DATABASE_URL` trỏ vào `toantrung_wms_e2e_test`, các dòng rác đó
 *   nằm lại trong DB và làm API `GET /inventory-journals` trả 503
 *   `INVENTORY_OPENING_UNDATED` cho TOÀN BỘ người dùng — vì adapter sổ cái
 *   cố ý từ chối khi tồn đầu chưa có bút toán có ngày.
 *
 *   Guard cũ chỉ kiểm tra `pathname.endsWith('_test')`. Điều đó KHÔNG đủ:
 *   `toantrung_wms_e2e_test` CŨNG kết thúc bằng `_test`, nên test vẫn ghi
 *   rác vào DB mà backend Docker đang dùng.
 *
 * QUY TẮC MỚI (3 lớp):
 *   1. Tên DB phải kết thúc bằng `_test` (giữ quy tắc cũ).
 *   2. Tên DB phải KHÔNG nằm trong danh sách DB "cấm" — các DB đang được
 *      dùng làm môi trường vận hành (dev / Docker / QA). Xem `FORBIDDEN`.
 *   3. Test phải dùng biến `*_TEST_DATABASE_URL` riêng, KHÔNG được fallback
 *      về `DATABASE_URL` chung (tránh trỏ nhầm vào DB vận hành).
 *
 * Ngoài ra helper cung cấp `cleanupTestFixtures()` để test dọn dữ liệu tạo
 * ra trong `afterAll`, để lần chạy sau không còn sót.
 */
import type { PrismaClient } from '@prisma/client';

/**
 * Các DB KHÔNG được dùng làm DB test. Tên được so khớp chính xác (exact
 * match, không phải pattern) để tránh chặn nhầm DB hợp lệ.
 *
 * - `toantrung_wms`          : DB dev đầu tiên (danh mục + 7 tài khoản).
 * - `toantrung_wms_qa_test`  : DB QA dùng chung, có dữ liệu nghiệp vụ thật.
 * - `toantrung_wms_e2e_test` : DB mà backend Docker đang chạy.
 */
export const FORBIDDEN_TEST_DATABASES = [
  'toantrung_wms',
  'toantrung_wms_qa_test',
  'toantrung_wms_e2e_test',
] as const;

/** Chuẩn hoá tên DB từ URL (bỏ query string, decode). */
export function databaseNameFromUrl(url: string): string {
  const path = new URL(url).pathname.replace(/^\//, '');
  return decodeURIComponent(path);
}

/**
 * Kiểm tra URL có phải DB test an toàn hay không.
 * @throws Error với thông báo rõ ràng nếu không an toàn.
 */
export function assertSafeTestDatabaseUrl(
  url: string | undefined,
  sourceVarName: string,
): string {
  if (!url)
    throw new Error(
      `${sourceVarName} chưa được đặt. ` +
        'Test tích hợp PHẢI dùng biến *_TEST_DATABASE_URL riêng, ' +
        'không được fallback về DATABASE_URL chung.',
    );

  let name: string;
  try {
    name = databaseNameFromUrl(url);
  } catch {
    throw new Error(`${sourceVarName} không phải URL hợp lệ.`);
  }

  if (!name.endsWith('_test'))
    throw new Error(
      `${sourceVarName} phải trỏ tới database có tên kết thúc bằng "_test" (đang là "${name}").`,
    );

  const forbidden = (FORBIDDEN_TEST_DATABASES as readonly string[]).includes(
    name,
  );
  if (forbidden)
    throw new Error(
      `TỪ CHỐI chạy test trên database "${name}". ` +
        'Database này đang được dùng làm môi trường vận hành — test sẽ ghi rác vào đó ' +
        '(đã xảy ra 2026-11-29: inventories.opening_stock <> 0 làm API Nhật ký trả 503). ' +
        'Hãy tạo database test riêng, ví dụ "toantrung_wms_test".',
    );

  return url;
}

/**
 * Dọn dữ liệu test theo các kho mà test vừa tạo.
 *
 * Thứ tự xoá theo khóa ngoại (con -> cha):
 *   inventory_transactions -> material_return_details -> material_returns
 *   -> goods_issue_details -> goods_issue_notes
 *   -> goods_receipt_details -> goods_receipt_notes
 *   -> stock_take_details -> stock_take_notes
 *   -> inventories -> batches -> warehouses -> materials
 *   -> suppliers -> project_sites
 *
 * @param db   PrismaClient (hoặc PrismaService — đều extend PrismaClient).
 * @param keys Danh sách khóa test (tiền tố mã kho) cần dọn.
 */
export async function cleanupTestFixtures(
  db: PrismaClient,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;

  const materialCodes = [...keys];

  const warehouses = await db.warehouse.findMany({
    where: { warehouseCode: { in: materialCodes } },
    select: { id: true },
  });
  const warehouseIds = warehouses.map((w) => w.id);

  const issues = await db.goodsIssueNote.findMany({
    where: { warehouseId: { in: warehouseIds } },
    select: { id: true },
  });
  const issueIds = issues.map((i) => i.id);

  const receipts = await db.goodsReceiptNote.findMany({
    where: { warehouseId: { in: warehouseIds } },
    select: { id: true },
  });
  const receiptIds = receipts.map((r) => r.id);

  const stocktakes = await db.stockTakeNote.findMany({
    where: { warehouseId: { in: warehouseIds } },
    select: { id: true },
  });
  const stocktakeIds = stocktakes.map((s) => s.id);

  const returns = await db.materialReturn.findMany({
    where: { returnWarehouseId: { in: warehouseIds } },
    select: { id: true },
  });
  const returnIds = returns.map((r) => r.id);

  const batchIds = (
    await db.batch.findMany({
      where: { materialCode: { in: materialCodes } },
      select: { id: true },
    })
  ).map((b) => b.id);

  await db.inventoryTransaction.deleteMany({
    where: {
      OR: [
        { warehouseId: { in: warehouseIds } },
        { materialCode: { in: materialCodes } },
        { issueId: { in: issueIds } },
        { returnId: { in: returnIds } },
      ],
    },
  });
  await db.materialReturnDetail.deleteMany({
    where: { returnId: { in: returnIds } },
  });
  await db.materialReturn.deleteMany({ where: { id: { in: returnIds } } });
  await db.goodsIssueDetail.deleteMany({ where: { issueId: { in: issueIds } } });
  await db.goodsIssueNote.deleteMany({ where: { id: { in: issueIds } } });
  await db.goodsReceiptDetail.deleteMany({
    where: { receiptId: { in: receiptIds } },
  });
  await db.goodsReceiptNote.deleteMany({ where: { id: { in: receiptIds } } });
  await db.stockTakeDetail.deleteMany({
    where: { stockTakeId: { in: stocktakeIds } },
  });
  await db.stockTakeNote.deleteMany({ where: { id: { in: stocktakeIds } } });
  await db.inventory.deleteMany({
    where: {
      OR: [
        { warehouseId: { in: warehouseIds } },
        { materialCode: { in: materialCodes } },
      ],
    },
  });
  await db.batch.deleteMany({ where: { id: { in: batchIds } } });
  await db.warehouse.deleteMany({ where: { id: { in: warehouseIds } } });
  await db.material.deleteMany({ where: { code: { in: materialCodes } } });
  await db.supplier.deleteMany({ where: { code: { in: materialCodes } } });
  await db.projectSite.deleteMany({ where: { code: { in: materialCodes } } });
}
