/**
 * H1 (BA 2026-12-06) — KIỂM TRA LOẠI SỐ LƯỢNG Ở TẦNG API (trước khi ghi DB).
 *
 * VÌ SAO CẦN LỚP NÀY (ngoài `InventoryCoreService`):
 *   `InventoryCoreService` chỉ chạy lúc GHI TỒN (lúc duyệt/xác nhận phiếu).
 *   Nếu chỉ kiểm tra ở đó thì kế toán nhập phiếu Nháp với số thập phân sai
 *   -> vẫn LƯU ĐƯỢC phiếu nháp -> chỉ khi duyệt mới báo lỗi -> lãng phí công
 *   sức sửa lại. BA yêu cầu (2026-12-07): "lỗi sớm, báo mã vật tư và dòng".
 *
 *   Hàm này kiểm tra NGAY khi tạo/sửa phiếu nhập, phiếu xuất, phiếu thu hồi
 *   và PATCH counts của kiểm kê -> trả 400 kèm mã vật tư + số dòng.
 *
 * CỜ `ENFORCE_QUANTITY_TYPE` (mặc định TẮT):
 *   - TẮT: chỉ kiểm tra định dạng + số lượng > 0 (hành vi như trước H1).
 *   - BẬT: thêm chặn số thập phân ở vật tư `INTEGER` (sau khi seed cờ DECIMAL
 *     và BA duyệt). Xem `common/quantity-type.ts` để biết thứ tự triển khai.
 *
 * DÙNG NHƯ THẾ NÀO (hàm thuần, không cần DI -> không đụng fixture cũ):
 *   await assertQuantityTypeAllowed(tx, [
 *     { materialCode: 'VT001', quantity: '5.5', lineLabel: 'dòng 1' },
 *   ]);
 */
import { Prisma } from '@prisma/client';
import {
  assertQuantitiesAllowed,
  isQuantityTypeEnforced,
} from '../common/quantity-type';

/**
 * Client tối thiểu cần cho việc tra `quantity_type`.
 * Nhận cả `PrismaService` (extends PrismaClient) lẫn `Prisma.TransactionClient`
 * mà không cần `any`.
 */
export interface QuantityTypeLookupClient {
  material: {
    findMany(args: {
      where: { code: { in: string[] } };
      select: { code: true; quantityType: true };
    }): Promise<Array<{ code: string; quantityType: string }>>;
  };
}

/** Một dòng cần kiểm tra số lượng. */
export interface QuantityCheckLine {
  /** Mã vật tư — dùng để tra `quantity_type` và báo lỗi. */
  materialCode: string;
  /** Số lượng dạng chuỗi (đúng như DTO nhận). */
  quantity: string;
  /** Nhãn dòng để báo lỗi ("dòng 3"). */
  lineLabel?: string | null;
}

/**
 * Tra `quantity_type` cho nhiều mã vật tư trong 1 lần truy vấn.
 * Mã không tồn tại / không active -> coi như `INTEGER` (mặc định an toàn,
 * và chính tầng nghiệp vụ khác sẽ báo `INVALID_MATERIAL`).
 */
async function loadQuantityTypes(
  client: QuantityTypeLookupClient,
  materialCodes: readonly string[],
): Promise<Map<string, string>> {
  const codes = [
    ...new Set(materialCodes.map((c) => c.trim()).filter((c) => c.length > 0)),
  ];
  const map = new Map<string, string>();
  if (!codes.length) return map;
  const rows = await client.material.findMany({
    where: { code: { in: codes } },
    select: { code: true, quantityType: true },
  });
  for (const row of rows) {
    map.set(row.code, row.quantityType);
  }
  return map;
}

/**
 * Kiểm tra số lượng của các dòng theo `quantity_type` của vật tư.
 *
 * @param client  prisma client hoặc transaction client.
 * @param lines   các dòng cần kiểm tra (mã vật tư + số lượng + nhãn dòng).
 * @param enforce bật/tắt chặn thập phân; mặc định lấy từ cờ môi trường.
 * @throws BadRequestException 400 `QUANTITY_MUST_BE_INTEGER` / `INVALID_QUANTITY`.
 */
export async function assertQuantityTypeAllowed(
  client: QuantityTypeLookupClient,
  lines: readonly QuantityCheckLine[],
  enforce: boolean = isQuantityTypeEnforced(),
): Promise<void> {
  if (!lines.length) return;
  // Cờ tắt -> giữ nguyên hành vi trước H1: không chặn thập phân.
  if (!enforce) return;
  const types = await loadQuantityTypes(
    client,
    lines.map((l) => l.materialCode),
  );
  assertQuantitiesAllowed(
    lines.map((line, index) => ({
      quantity: line.quantity,
      quantityType: types.get(line.materialCode.trim()) ?? 'INTEGER',
      materialCode: line.materialCode,
      lineLabel: line.lineLabel ?? `dòng ${index + 1}`,
    })),
  );
}

/**
 * Biến thể cho DTO dùng `materialCode` trực tiếp (phiếu xuất, thu hồi).
 * Tự sinh nhãn dòng theo thứ tự để báo lỗi rõ dòng nào sai.
 */
export async function assertMaterialCodeQuantityAllowed(
  client: QuantityTypeLookupClient,
  lines: ReadonlyArray<{ materialCode: string; quantity: string }>,
  enforce: boolean = isQuantityTypeEnforced(),
): Promise<void> {
  await assertQuantityTypeAllowed(
    client,
    lines.map((line, index) => ({
      materialCode: line.materialCode,
      quantity: line.quantity,
      lineLabel: `dòng ${index + 1}`,
    })),
    enforce,
  );
}

/**
 * Kiểu client đầy đủ của Prisma — dùng để khẳng định tương thích với
 * `PrismaService` (extends PrismaClient) và `Prisma.TransactionClient`.
 * Nếu Prisma đổi chữ ký `findMany`, biên dịch sẽ báo lỗi ngay.
 */
export type PrismaQuantityClient = Prisma.TransactionClient &
  QuantityTypeLookupClient;
