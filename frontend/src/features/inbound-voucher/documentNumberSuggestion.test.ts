import { describe, expect, it } from 'vitest';

import {
  nextDocumentNumber,
  pickDocumentNumberSuggestion,
  suggestNextDocumentNumbers,
} from './documentNumberSuggestion';

describe('documentNumberSuggestion', () => {
  it('tăng hậu tố số, giữ số 0 đệm (PNK003 -> PNK004)', () => {
    expect(nextDocumentNumber('PNK003')).toBe('PNK004');
    expect(nextDocumentNumber('pnk003')).toBe('PNK004');
  });

  it('xử lý tràn hàng chục và giữ độ rộng (PNK009 -> PNK010)', () => {
    expect(nextDocumentNumber('PNK009')).toBe('PNK010');
    expect(nextDocumentNumber('PNK099')).toBe('PNK100');
  });

  it('xử lý mã năm + dãy số (MH20260001 -> MH20260002)', () => {
    expect(nextDocumentNumber('MH20260001')).toBe('MH20260002');
  });

  it('bỏ qua mã không hợp lệ', () => {
    expect(nextDocumentNumber('')).toBeNull();
    expect(nextDocumentNumber('PNK')).toBeNull();
    expect(nextDocumentNumber('---')).toBeNull();
  });

  it('chọn số lớn nhất theo giá trị số, không theo chuỗi', () => {
    const out = suggestNextDocumentNumbers(['PNK9', 'PNK10', 'MH20260001']);
    expect(out.find((s) => s.prefix === 'PNK')?.next).toBe('PNK11');
    expect(out.find((s) => s.prefix === 'MH')?.next).toBe('MH20260002');
  });

  it('gợi ý theo tiền tố đang gõ', () => {
    const suggestions = suggestNextDocumentNumbers(['PNK003', 'MH20260001']);
    expect(pickDocumentNumberSuggestion(suggestions, 'pnk')).toBe('PNK004');
    expect(pickDocumentNumberSuggestion(suggestions, '')).toBe('PNK004');
    expect(pickDocumentNumberSuggestion([], '')).toBeNull();
  });
});
