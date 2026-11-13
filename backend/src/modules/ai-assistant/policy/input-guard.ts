/** Kiểm tra độ dài và ký tự điều khiển trước khi gọi mô hình. */
export interface InputGuardResult {
  ok: boolean;
  code?: 'VALIDATION_ERROR';
  message?: string;
}

export function checkInputLength(question: string, maxChars: number): InputGuardResult {
  const text = (question ?? '').trim();
  if (!text) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Câu hỏi không được để trống' };
  }
  if (text.length > maxChars) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: `Câu hỏi quá dài (tối đa ${maxChars} ký tự)`,
    };
  }
  // Chặn ký tự điều khiển nguy hiểm, giữ lại xuống dòng/tab.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Câu hỏi chứa ký tự không hợp lệ' };
  }
  return { ok: true };
}
