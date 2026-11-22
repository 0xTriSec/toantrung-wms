/** Dinh dang so kho theo vi-VN: 1000 -> "1.000", 20.5 -> "20,5", 20 -> "20". */
export function formatViQty(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'string' ? Number(String(value).replace(/\s/g, '').replace(',', '.')) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return n.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

/** Chuyen chuoi nguoi dung go (chap nhan dau "," hoac ".") ve so. */
export function parseViQtyInput(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const t = String(raw).trim();
  if (!t) return null;
  // Cho phep ca "1.000,5" (vi-VN) va "1000.5": bo dau cham ngan cach hang nghin neu co dau phay.
  let s = t.replace(/\s/g, '');
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}
