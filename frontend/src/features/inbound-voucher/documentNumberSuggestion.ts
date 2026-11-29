/**
 * Gợi ý số chứng từ tiếp theo cho phiếu nhập (MH/PNK + dãy số).
 *
 * Chỉ phục vụ UX trên form tạo phiếu: KHÔNG thay đổi API, KHÔNG thay đổi
 * validation, KHÔNG tự sinh mã phía backend. Số gợi ý vẫn phải đi qua
 * kiểm tra trùng DOCUMENT_EXISTS như người dùng nhập tay.
 *
 * Ví dụ: PNK003 -> PNK004, MH20260001 -> MH20260002 (giữ số 0 đệm).
 */

export interface ParsedDocumentNumber {
  prefix: string;
  digits: string;
  width: number;
}

const CODE_RE = /^\s*([A-Za-z]+)(\d+)\s*$/;

export function parseDocumentNumber(code: string): ParsedDocumentNumber | null {
  if (typeof code !== 'string') return null;
  const m = CODE_RE.exec(code);
  if (!m) return null;
  const [, prefix, digits] = m;
  // Dãy số quá dài thì bỏ qua để tránh tràn số khi +1.
  if (!digits || digits.length > 15) return null;
  return { prefix: prefix.toUpperCase(), digits, width: digits.length };
}

function incrementDigits(digits: string): string {
  const next = (BigInt(digits) + 1n).toString();
  return next.length >= digits.length
    ? next
    : next.padStart(digits.length, '0');
}

/** Số tiếp theo cho đúng 1 mã (PNK003 -> PNK004). Không hợp lệ thì null. */
export function nextDocumentNumber(code: string): string | null {
  const parsed = parseDocumentNumber(code);
  if (!parsed) return null;
  return `${parsed.prefix}${incrementDigits(parsed.digits)}`;
}

export interface DocumentNumberSuggestion {
  /** Tiền tố đã chuẩn hóa chữ hoa, vd "PNK". */
  prefix: string;
  /** Số gợi ý đầy đủ, vd "PNK004". */
  next: string;
}

/**
 * Tính số tiếp theo cho từng tiền tố từ danh sách số CT hiện có.
 * So sánh theo giá trị số (BigInt) nên PNK9 < PNK10 dù khác độ dài chuỗi.
 * Giữ độ rộng 0 đệm theo mã đang giữ giá trị lớn nhất.
 */
export function suggestNextDocumentNumbers(
  codes: Iterable<string | null | undefined>,
): DocumentNumberSuggestion[] {
  const best = new Map<string, { value: bigint; width: number }>();
  for (const raw of codes) {
    if (typeof raw !== 'string') continue;
    const parsed = parseDocumentNumber(raw);
    if (!parsed) continue;
    const value = BigInt(parsed.digits);
    const current = best.get(parsed.prefix);
    if (!current || value > current.value) {
      best.set(parsed.prefix, { value, width: parsed.width });
    } else if (value === current.value && parsed.width > current.width) {
      best.set(parsed.prefix, { value, width: parsed.width });
    }
  }
  return [...best.entries()]
    .map(([prefix, { value, width }]) => {
      const next = (value + 1n).toString();
      return {
        prefix,
        next: `${prefix}${next.length >= width ? next : next.padStart(width, '0')}`,
      };
    })
    .sort((a, b) => a.prefix.localeCompare(b.prefix));
}

/**
 * Chọn 1 gợi ý phù hợp với nội dung đang gõ:
 * - Gõ "PNK" hoặc "pnk003" -> gợi ý tiếp theo của tiền tố PNK.
 * - Bỏ trống -> ưu tiên PNK, rồi MH, rồi gợi ý đầu tiên.
 *
 * BA 2026-11-29: `preferredPrefix` cho phép ưu tiên tiền tố của nghiệp vụ
 * đang làm (kho thu hồi -> "TH" cho phiếu thu hồi).
 */
export function pickDocumentNumberSuggestion(
  suggestions: DocumentNumberSuggestion[],
  typed?: string,
  preferredPrefix?: string,
): string | null {
  if (suggestions.length === 0) return null;
  const m = typeof typed === 'string' ? /^\s*([A-Za-z]+)/.exec(typed) : null;
  if (m) {
    const found = suggestions.find((s) => s.prefix === m[1].toUpperCase());
    if (found) return found.next;
  }
  if (!typed || !typed.trim()) {
    const preferred = preferredPrefix
      ? suggestions.find((s) => s.prefix === preferredPrefix.toUpperCase())
      : undefined;
    return (
      preferred ??
      suggestions.find((s) => s.prefix === 'PNK') ??
      suggestions.find((s) => s.prefix === 'MH') ??
      suggestions[0]
    ).next;
  }
  return null;
}
