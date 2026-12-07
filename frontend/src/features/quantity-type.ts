/**
 * H1 (BA 2026-12-06): số lượng vật tư có 2 loại — INTEGER (nguyên dương) và
 * DECIMAL (tối đa 3 chữ số lằn). Backend trả `quantity_type` trong danh mục
 * vật tư; UI cần theo đúng loại để:
 *   - INTEGER: precision = 0, step = 1, chỉ nhập số nguyên.
 *   - DECIMAL: precision = 3, step = 0.001, cho tối đa 3 chữ số lẻ.
 *
 * Backend vẫn là lớp kiểm tra cuối cùng (400 QUANTITY_MUST_BE_INTEGER),
 * UI chỉ để giảm nhập sai ngay tại chỗ.
 */

export type QuantityType = 'INTEGER' | 'DECIMAL';

export const DECIMAL_MAX_SCALE = 3;

export const DEFAULT_QUANTITY_TYPE: QuantityType = 'INTEGER';

export function normalizeQuantityType(raw: unknown): QuantityType {
  const value = String(raw ?? '').trim().toUpperCase();
  return value === 'DECIMAL' ? 'DECIMAL' : DEFAULT_QUANTITY_TYPE;
}

export interface QuantityPrecision {
  precision: number;
  step: number;
  isInteger: boolean;
}

/** Precision/step cho InputNumber theo loại số lượng của vật tư. */
export function quantityPrecision(raw: unknown): QuantityPrecision {
  const type = normalizeQuantityType(raw);
  if (type === 'DECIMAL') {
    return { precision: DECIMAL_MAX_SCALE, step: 0.001, isInteger: false };
  }
  return { precision: 0, step: 1, isInteger: true };
}

/**
 * Chuẩn hóa số lượng người dùng nhập theo loại vật tư.
 * - INTEGER: làm tròn xuống số nguyên gần nhất.
 * - DECIMAL: làm tròn tối đa 3 chữ số lằn (không dùng toFixed để tránh
 *   sai số của IEEE-754, ví dụ 1.005 -> 1.005 chứ không phải 1.00).
 */
export function normalizeQuantityValue(value: number | string | null | undefined, rawType: unknown): number | '' {
  if (value === null || value === undefined || value === '') return '';
  const num = typeof value === 'string' ? Number(value.replace(/\s/g, '').replace(/\./g, '').replace(/,/g, '.')) : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) return '';

  const type = normalizeQuantityType(rawType);
  if (type === 'INTEGER') return Math.trunc(num);

  const factor = 10 ** DECIMAL_MAX_SCALE;
  const scaled = Math.round(num * factor);
  // Sửa lỗi biểu diễn: 1.005 * 1000 = 1004.9999999999999
  const rounded = Number((Math.round(scaled / 1) * 1e-9 + scaled) / factor);
  return Number(rounded.toFixed(DECIMAL_MAX_SCALE));
}

/** Kiểm tra số lượng có hợp lệ với loại vật tư hay không (dùng cho Form rule). */
export function isQuantityAllowed(value: number | string | null | undefined, rawType: unknown): boolean {
  if (value === null || value === undefined || value === '') return false;
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0) return false;
  const type = normalizeQuantityType(rawType);
  if (type === 'DECIMAL') {
    const factor = 10 ** DECIMAL_MAX_SCALE;
    return Math.abs(num * factor - Math.round(num * factor)) < 1e-6;
  }
  return Number.isInteger(num);
}

/** Thông báo lỗi cho Form rule khi số lượng không khớp loại vật tư. */
export function quantityErrorMessage(rawType: unknown): string {
  return normalizeQuantityType(rawType) === 'DECIMAL'
    ? 'Số lượng tối đa 3 chữ số thập phân'
    : 'Số lượng phải là số nguyên dương';
}
