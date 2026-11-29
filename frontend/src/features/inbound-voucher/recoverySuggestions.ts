/**
 * Logic gợi ý vật tư thu hồi cho kho THUHOI (BA 2026-11-29).
 *
 * Nhu cầu BA: "Công trình đó đã nhập gì? thì hiển thị gợi ý những cái đã
 * nhập đó để thu hồi lại, mình không cần điền thủ công".
 *
 * Quy tắc:
 *  - Chỉ gợi ý vật tư CÒN THU HỒI ĐƯỢC (đã xuất cho công trình − đã thu hồi
 *    về > 0). Vật tư đã thu hồi hết rồi thì không gợi ý nữa.
 *  - Sắp xếp theo số lượng còn thu hồi được giảm dần.
 *  - Số lượng gợi ý = số lượng còn thu hồi được (kế toán chỉ cần nhấn Enter).
 *
 * Thuần túy (pure) — không đụng API, dễ test hồi quy.
 */

import type { RecoveryProjectMaterialSuggestion } from './recoveryReturnApi';

/** Số lượng thu hồi được tối đa theo gợi ý (số gợi ý BE trả về). */
export const MAX_RECOVERY_SUGGESTIONS = 200;

/**
 * Đọc số lượng từ chuỗi Decimal của BE (Decimal(18,3)).
 *
 * BE trả về dạng "100.000" = 100 đơn vị (3 chữ số lẻ) — KHÔNG phải 100 nghìn.
 * Nên phải parse theo chuẩn số thập phân, tuyệt đối không bỏ dấu chấm.
 */
function toNumber(raw: string | undefined | null): number {
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Lọc + sắp xếp gợi ý vật tư thu hồi.
 *
 * @param suggestions Danh sách gợi ý thô từ BE.
 * @returns Danh sách đã lọc (còn thu hồi được) + sắp xếp, có nhãn hiển thị.
 */
export function buildRecoveryMaterialSuggestions(
  suggestions: readonly RecoveryProjectMaterialSuggestion[],
): Array<{
  code: string;
  name: string;
  unit: string;
  /** Số lượng còn thu hồi được. */
  recoverable: number;
  /** Nhãn hiển thị trong dropdown (VD: "VT01 · Tên vật tư — còn thu hồi 70"). */
  label: string;
  /** Lô gợi ý (vật tư đã xuất theo lô nào thì thu hồi đúng lô đó). */
  lotCode?: string;
  condition: string;
}> {
  return suggestions
    .map((item) => ({
      code: item.materialCode,
      name: item.materialName ?? '',
      unit: item.unit ?? '',
      recoverable: toNumber(item.recoverableQuantity),
      lotCode: item.suggestedLotCode,
      condition: item.suggestedCondition ?? 'usable',
    }))
    .filter((item) => item.recoverable > 0)
    .sort((a, b) => {
      if (b.recoverable !== a.recoverable) return b.recoverable - a.recoverable;
      return a.code.localeCompare(b.code);
    })
    .slice(0, MAX_RECOVERY_SUGGESTIONS)
    .map((item) => ({
      ...item,
      label:
        item.name
          ? `${item.code} · ${item.name} — còn thu hồi ${item.recoverable.toLocaleString('vi-VN')}`
          : `${item.code} — còn thu hồi ${item.recoverable.toLocaleString('vi-VN')}`,
    }));
}

/**
 * Tự động điền dòng vật tư từ gợi ý (BA 2026-11-29).
 *
 * Mục tiêu: kế toán KHÔNG phải gõ tay. Chỉ điền vào dòng vật tư TRỐNG
 * đầu tiên, không ghi đè dòng đã nhập.
 *
 * @param current Vật tư đang có trong form.
 * @param suggestions Gợi ý đã lọc (buildRecoveryMaterialSuggestions).
 * @param projectCode Mã SPCT đang chọn — điền luôn vào dòng (kho thu hồi
 *   chỉ có 1 nguồn công trình, cột MÃ CÔNG TRÌNH chỉ hiển thị lại).
 * @returns Danh sách vật tư mới, hoặc `null` nếu không có gì để điền.
 */
export function fillMaterialsFromSuggestions<
  T extends { materialCode?: string; quantity?: number },
>(
  current: readonly T[],
  suggestions: ReadonlyArray<{
    code: string;
    name: string;
    unit: string;
    recoverable: number;
    lotCode?: string;
  }>,
  projectCode?: string,
): T[] | null {
  const next = current.map((item) => ({ ...item }));
  // Tìm dòng trống đầu tiên (chưa có mã vật tư) — không đụng dòng đã nhập.
  const emptyIndex = next.findIndex((item) => !item.materialCode?.trim());
  if (emptyIndex === -1) return null;
  if (suggestions.length === 0) return null;

  // Ưu tiên vật tư chưa có trong phiếu để tránh trùng.
  const existing = new Set(
    next
      .map((item) => item.materialCode?.trim())
      .filter((code): code is string => Boolean(code)),
  );
  const candidate =
    suggestions.find((item) => !existing.has(item.code)) ?? suggestions[0];

  next[emptyIndex] = {
    ...next[emptyIndex],
    materialCode: candidate.code,
    materialName: candidate.name,
    unit: candidate.unit,
    quantity: candidate.recoverable,
    ...(candidate.lotCode ? { lotCode: candidate.lotCode } : {}),
    ...(projectCode ? { projectCode } : {}),
  } as T;
  return next;
}
