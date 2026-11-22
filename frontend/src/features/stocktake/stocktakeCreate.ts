/** Tiện ích form tạo đợt kiểm kê (G3/R5): chuẩn hóa mã, chặn trùng dòng, kiểm tra danh mục. */

export interface CreateLine {
  materialCode: string;
  batchCode?: string;
  materialName?: string | null;
  unit?: string | null;
  refQty?: number | null;
}

export function normalizeCode(raw: string | null | undefined): string {
  return String(raw ?? '').trim().toUpperCase();
}

/** Khóa trùng: cùng vật tư + cùng lô (lô trống coi như một). */
export function lineKey(line: { materialCode: string; batchCode?: string | null }): string {
  const code = normalizeCode(line.materialCode);
  const lot = normalizeCode(line.batchCode ?? '');
  return `${code}||${lot}`;
}

export function isDuplicateLine(
  lines: Array<{ materialCode: string; batchCode?: string | null }>,
  candidate: { materialCode: string; batchCode?: string | null },
): boolean {
  const key = lineKey(candidate);
  return lines.some((l) => lineKey(l) === key);
}

/** Kiểm tra mã gõ tay có nằm trong danh mục không (so không phân biệt hoa/thường, khoảng trắng). */
export function isKnownMaterial(code: string, catalogCodes: Iterable<string>): boolean {
  const want = normalizeCode(code);
  if (!want) return false;
  for (const c of catalogCodes) {
    if (normalizeCode(c) === want) return true;
  }
  return false;
}

export function validateCreateLines(lines: CreateLine[]): string | null {
  if (lines.length === 0) return 'Hãy thêm ít nhất một vật tư vào đợt.';
  if (lines.length > 500) return 'Mỗi đợt tối đa 500 dòng.';
  for (const l of lines) {
    if (!normalizeCode(l.materialCode)) return 'Mã vật tư không được để trống.';
  }
  const seen = new Set<string>();
  for (const l of lines) {
    const k = lineKey(l);
    if (seen.has(k)) return `Vật tư ${normalizeCode(l.materialCode)} bị trùng lô, hãy gộp thành một dòng.`;
    seen.add(k);
  }
  return null;
}
