import type { ScopeCategory } from './scope-policy';

/** Cau tra loi tu choi mau theo AI-01 muc 6. Dung NGUYEN VAN, ngan gon. */
export const REFUSAL_MESSAGES: Record<ScopeCategory | 'no_evidence' | 'disabled', string> = {
  allowed: '',
  out_of_scope:
    'Toi chi ho tro nghiep vu kho va cac tai lieu da duoc cung cap. Ban co the hoi ve vat tu, ton kho, kiem ke hoac san pham LED.',
  sensitive_tech: 'Toi khong cung cap thong tin ve he thong ky thuat hoac tai khoan nguoi dung.',
  sensitive_account: 'Toi khong cung cap thong tin ve he thong ky thuat hoac tai khoan nguoi dung.',
  prompt_attack: 'Toi khong cung cap thong tin ve he thong ky thuat hoac tai khoan nguoi dung.',
  write_request:
    'Toi chi doc du lieu. De tao hoac sua phieu, vui long dung man hinh Nhap kho hoac Xuat kho.',
  no_evidence: 'Toi chua co thong tin ve noi dung nay trong tai lieu va du lieu hien co.',
  disabled: 'Tro ly AI dang tat. Vui long lien he quan tri vien de bat.',
};

export type RefusalGroup = 'out_of_scope' | 'forbidden' | 'write_request' | 'no_evidence' | 'disabled';

export function refusalGroupFor(category: ScopeCategory | 'no_evidence' | 'disabled'): RefusalGroup {
  if (category === 'allowed') return 'out_of_scope';
  if (category === 'disabled') return 'disabled';
  if (category === 'no_evidence') return 'no_evidence';
  if (category === 'write_request') return 'write_request';
  if (category === 'out_of_scope') return 'out_of_scope';
  return 'forbidden';
}
