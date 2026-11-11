/**
 * Loc dau ra: che mau nhay cam truoc khi tra cho nguoi dung.
 * Chi ghi do dai / so token / ma trang thai, KHONG log noi dung.
 */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_RE = /Bearer\s+[A-Za-z0-9\-._~+/=]{8,}/gi;
const API_KEY_RE = /(api[_-]?key|GEMINI_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9\-_]{8,}['"]?/gi;
const CONN_RE = /(postgres(ql)?|mysql|mongodb)(\+srv)?:\/\/[^\s'"]+/gi;
const WIN_PATH_RE = /[A-Za-z]:\\[^\s'"]*/g;
const NIX_PATH_RE = /\/(home|root|etc|var|opt|srv|data|app|tmp)\/[^\s'"]*/g;

export function scrubOutput(text: string): string {
  let out = text ?? '';
  out = out.replace(EMAIL_RE, '[da-an-email]');
  out = out.replace(BEARER_RE, 'Bearer [da-an]');
  out = out.replace(API_KEY_RE, 'api-key [da-an]');
  out = out.replace(CONN_RE, '[da-an-chuoi-ket-noi]');
  out = out.replace(WIN_PATH_RE, '[da-an-duong-dan]');
  out = out.replace(NIX_PATH_RE, '[da-an-duong-dan]');
  return out;
}

/** Rut gon cau hoi de luu log: toi da 200 ky tu, da che mau nhay cam. */
export function questionPreview(question: string): string {
  const scrubbed = scrubOutput(question ?? '').replace(/\s+/g, ' ').trim();
  return scrubbed.slice(0, 200);
}
