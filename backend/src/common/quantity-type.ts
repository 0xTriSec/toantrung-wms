/**
 * H1 (BA 2026-12-06) — Loại số lượng của vật tư: NGUYÊN DƯƠNG vs THẬP PHÂN.
 *
 * VÌ SAO CẦN FILE NÀY:
 *   20 mã vật tư của BA được nhập/xuất bằng SỐ THẬP PHÂN (tối đa 3 chữ số lẻ),
 *   còn lại là số nguyên dương. Kiểm tra này phải áp dụng ở MỌI nơi ghi số
 *   lượng (phiếu nhập, phiếu xuất, thu hồi, kiểm kê, import dữ liệu) — nên
 *   gom vào 1 hàm dùng chung để không lọt chỗ.
 *
 * HỢP ĐỒNG:
 *   - `INTEGER` (mặc định): số lượng phải là số NGUYÊN. Nhập `5.5` -> 400
 *     `QUANTITY_MUST_BE_INTEGER` (kèm mã vật tư + tên dòng để kế toán biết
 *     dòng nào sai).
 *   - `DECIMAL`: số lượng phải > 0, tối đa 3 chữ số thập phân.
 *   - Mọi phép so sánh/tính toán dùng `Prisma.Decimal` (KHÔNG dùng `number`)
 *     để tránh lỗi nhị phân (0.1 + 0.2 !== 0.3).
 */
import { Prisma } from '@prisma/client';
import { badRequest } from '../common/validation';

/** Loại số lượng hợp lệ (khớp cột `materials.quantity_type`). */
export const QUANTITY_TYPES = ['INTEGER', 'DECIMAL'] as const;
export type QuantityType = (typeof QUANTITY_TYPES)[number];

/** Mặc định khi vật tư chưa có `quantity_type` (dữ liệu cũ) -> số nguyên dương. */
export const DEFAULT_QUANTITY_TYPE: QuantityType = 'INTEGER';

/** Số chữ số thập phân tối đa (khớp `Decimal(18,3)` đang dùng ở các bảng). */
export const MAX_DECIMAL_PLACES = 3;

/** Số chữ số nguyên tối đa (khớp `Decimal(18,3)` -> 15 chữ số nguyên). */
export const MAX_INTEGER_DIGITS = 15;

/** Chuẩn hoá giá trị `quantity_type` đọc từ DB về kiểu hợp lệ. */
export function normalizeQuantityType(raw: unknown): QuantityType {
  const v = String(raw ?? '').trim().toUpperCase();
  return (QUANTITY_TYPES as readonly string[]).includes(v)
    ? (v as QuantityType)
    : DEFAULT_QUANTITY_TYPE;
}

/**
 * Vật tư có cho phép số thập phân không.
 * @param quantityType giá trị cột `materials.quantity_type`
 */
export function allowsDecimal(quantityType: unknown): boolean {
  return normalizeQuantityType(quantityType) === 'DECIMAL';
}

/** Số thập phân có phần lẻ khác 0 không (dùng Decimal, không dùng float). */
export function hasFractionalPart(value: Prisma.Decimal): boolean {
  return !value.equals(value.toDecimalPlaces(0));
}

/**
 * Kiểm tra số lượng theo loại của vật tư.
 *
 * @param raw          số lượng dạng chuỗi (đúng như DTO nhận).
 * @param quantityType loại số lượng của vật tư (`INTEGER` | `DECIMAL`).
 * @param context      thông tin để báo lỗi dễ hiểu (mã vật tư, tên dòng).
 * @param enforce      bật/tắt việc CHẶN số thập phân ở vật tư `INTEGER`.
 *   Mặc định lấy từ cờ `ENFORCE_QUANTITY_TYPE` (mặc định TẮT). Khi TẮT, vẫn
 *   kiểm tra định dạng + số lượng > 0 (hành vi như trước H1) nhưng KHÔNG chặn
 *   phần thập phân — để deploy an toàn trước khi seed cờ `DECIMAL`.
 * @returns số lượng dạng `Prisma.Decimal` đã kiểm tra.
 * @throws BadRequestException 400 với mã `INVALID_QUANTITY` / `QUANTITY_MUST_BE_INTEGER`.
 */
export function assertQuantityAllowed(
  raw: string,
  quantityType: unknown,
  context?: { materialCode?: string | null; lineLabel?: string | null },
  enforce: boolean = isQuantityTypeEnforced(),
): Prisma.Decimal {
  const type = normalizeQuantityType(quantityType);

  if (typeof raw !== 'string' || !/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(raw)) {
    throw badRequest(
      'INVALID_QUANTITY',
      'Số lượng phải là số thập phân dương, tối đa 15 chữ số nguyên và 3 chữ số lẻ',
    );
  }

  const value = new Prisma.Decimal(raw);
  if (!value.isFinite() || value.lessThanOrEqualTo(0)) {
    throw badRequest('INVALID_QUANTITY', 'Số lượng phải lớn hơn 0');
  }

  if (enforce && type === 'INTEGER' && hasFractionalPart(value)) {
    const where = [
      context?.materialCode ? `vật tư ${context.materialCode}` : null,
      context?.lineLabel ? `dòng ${context.lineLabel}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    throw badRequest(
      'QUANTITY_MUST_BE_INTEGER',
      `Số lượng phải là số nguyên dương${where ? ` (${where})` : ''}. ` +
        'Vật tư này không nhập/xuất bằng số thập phân.',
    );
  }

  return value;
}

/**
 * Cờ cấu hình `ENFORCE_QUANTITY_TYPE` — BẬT/TẮT việc kiểm tra loại số lượng.
 *
 * MẶC ĐỊNH = TẮT (`false`).
 *
 * VÌ SAO CẦN CỜ (BA 2026-12-06, yêu cầu trước khi merge H1):
 *   Cột `materials.quantity_type` mới có, dữ liệu cũ đều là `INTEGER`. Nếu bật
 *   kiểm tra NGAY thì mọi dữ liệu lịch sử có số lẻ (và cả bộ dữ liệu thử
 *   trong e2e) sẽ bị chặn -> hỏng chức năng đang chạy ổn.
 *
 *   THỨ TỰ TRIỂN KHAI (bắt buộc theo thứ tự này):
 *     1. Deploy code CÓ cờ, cờ TẮT (mặc định) -> hành vi y như cũ.
 *     2. Chạy `prisma/seed-quantity-type.ts --apply` -> set `DECIMAL` cho đúng
 *        các mã BA đã duyệt (20 mã thập phân).
 *     3. BA duyệt xlsx + chốt `NHÔMTHANH`.
 *     4. BẬT cờ (`ENFORCE_QUANTITY_TYPE=true`) -> bắt đầu chặn số thập phân ở
 *        vật tư `INTEGER`.
 *
 *   Khi cờ TẮT: `assertQuantityAllowed` chỉ kiểm tra định dạng/số lượng > 0
 *   (như hành vi trước H1), KHÔNG chặn số thập phân ở vật tư `INTEGER`.
 */
export function isQuantityTypeEnforced(): boolean {
  const raw = String(process.env.ENFORCE_QUANTITY_TYPE ?? '').trim().toUpperCase();
  return raw === 'TRUE' || raw === '1' || raw === 'YES' || raw === 'ON';
}

/** Kiểm tra theo BẢNG nhiều dòng: gom hết dòng sai rồi báo 1 lần (nếu nhiều
 * dòng sai) — tránh bắt kế toán sửa lại từng dòng.
 */
export function assertQuantitiesAllowed(
  lines: Array<{
    quantity: string;
    quantityType: unknown;
    materialCode?: string | null;
    lineLabel?: string | null;
  }>,
): void {
  const invalid: Array<{ where: string; message: string }> = [];

  for (const line of lines) {
    try {
      assertQuantityAllowed(line.quantity, line.quantityType, {
        materialCode: line.materialCode,
        lineLabel: line.lineLabel,
      });
    } catch (error) {
      const e = error as {
        response?: { message?: string; code?: string };
        message?: string;
      };
      const code = e?.response?.code ?? 'INVALID_QUANTITY';
      const message =
        e?.response?.message ?? e?.message ?? 'Số lượng không hợp lệ';
      const where = [
        line.materialCode ? `vật tư ${line.materialCode}` : null,
        line.lineLabel ? `dòng ${line.lineLabel}` : null,
      ]
        .filter(Boolean)
        .join(', ');
      invalid.push({
        where: where || 'dòng không xác định',
        message: code === 'QUANTITY_MUST_BE_INTEGER' ? message : message,
      });
    }
  }

  if (invalid.length === 0) return;

  if (invalid.length === 1) {
    throw badRequest(
      'QUANTITY_MUST_BE_INTEGER',
      `${invalid[0].message} — ${invalid[0].where}`,
    );
  }

  const detail = invalid
    .map((v, idx) => `${idx + 1}. ${v.where}: ${v.message}`)
    .join('; ');
  throw badRequest(
    'QUANTITY_MUST_BE_INTEGER',
    `Có ${invalid.length} dòng số lượng không hợp lệ — ${detail}`,
  );
}
