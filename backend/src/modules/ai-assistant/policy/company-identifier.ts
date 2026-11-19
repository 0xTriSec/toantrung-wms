import { normalizeVietnamese } from './scope-policy';

/** Phát hiện định danh nội bộ: mã vật tư, số phiếu, hợp đồng, email, SĐT, bảng nhiều dòng. */
const MATERIAL_RE = /(^|[^a-z0-9])([nr]_[a-z0-9_.-]{1,40})/;
const MATERIAL_NORM_RE = /(^|[^a-z0-9])n [a-z0-9]{1,40}|(^|[^a-z0-9])r [a-z0-9]{1,40}/;
const VOUCHER_RE = /(^|[^a-z0-9])((px|pn|mh|bh|ch)[-_.\s]*\d)/;
const CUSTOMER_RE = /(^|[^a-z0-9])kh[-_.\s]*\d/;
const GENERIC_CODE_RE = /(^|[^a-z0-9])[a-z]{2,}[-_.\s]*\d{3,}/;
const CONTRACT_RE = /\d{3,10}\s*\/\s*20\d{2}\s*\/\s*hdcctb/;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/;
const PHONE_RE = /(^|[^0-9])(0\d{9,10}|\+84\d{9,10})([^0-9]|$)/;

export function hasCompanyIdentifier(question: string): boolean {
  const raw = question ?? '';
  if (!raw.trim()) return false;
  const rawLower = raw.toLowerCase();
  const normalized = normalizeVietnamese(raw);
  if (MATERIAL_RE.test(rawLower)) return true;
  if (MATERIAL_NORM_RE.test(normalized)) return true;
  if (CUSTOMER_RE.test(normalized)) return true;
  if (GENERIC_CODE_RE.test(normalized)) return true;
  if (VOUCHER_RE.test(normalized)) return true;
  if (CONTRACT_RE.test(normalized)) return true;
  if (EMAIL_RE.test(raw.toLowerCase())) return true;
  if (PHONE_RE.test(raw.replace(/[\s.]/g, (m) => (m === ' ' ? ' ' : m)))) return true;
  const digitsOnly = raw.replace(/[^0-9]/g, '');
  if (raw.replace(/\s/g, '').length >= 24 && digitsOnly.length >= 8) return true;
  const lines = raw.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length >= 3) return true;
  if (raw.includes('\t')) return true;
  const tabLike = (raw.match(/ {2,}/g) ?? []).length >= 2 && /\d/.test(raw);
  if (tabLike) return true;
  return false;
}
