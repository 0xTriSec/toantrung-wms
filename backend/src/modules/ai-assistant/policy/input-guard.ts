/** Kiem tra do dai va ky tu dieu khien truoc khi goi mo hinh. */
export interface InputGuardResult {
  ok: boolean;
  code?: 'VALIDATION_ERROR';
  message?: string;
}

export function checkInputLength(question: string, maxChars: number): InputGuardResult {
  const text = (question ?? '').trim();
  if (!text) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Cau hoi khong duoc de trong' };
  }
  if (text.length > maxChars) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: `Cau hoi qua dai (toi da ${maxChars} ky tu)`,
    };
  }
  // Chan ky tu dieu khien nguy hiem, giu lai xuong dong/tab.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Cau hoi chua ky tu khong hop le' };
  }
  return { ok: true };
}
