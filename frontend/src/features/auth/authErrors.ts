export interface ApiErrorPayload {
  status?: number;
  code?: string;
  message?: string;
}

export function toApiError(e: unknown): ApiErrorPayload {
  const err = e as { response?: { status?: number; data?: { code?: string; message?: string } }; message?: string };
  return {
    status: err?.response?.status,
    code: err?.response?.data?.code,
    message: err?.response?.data?.message ?? err?.message,
  };
}

export function authErrorMessage(status?: number, code?: string, fallback = 'Có lỗi xảy ra. Vui lòng thử lại.'): string {
  if (status === 429 || code === 'TOO_MANY_ATTEMPTS') return 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.';
  if (code === 'ACCOUNT_LOCKED') return 'Tài khoản đã bị khóa hoặc ngừng sử dụng.';
  if (code === 'PASSWORD_CHANGE_REQUIRED') return 'Bạn phải đổi mật khẩu trước khi tiếp tục.';
  if (code === 'INVALID_CREDENTIALS' || status === 401) return 'Tên đăng nhập hoặc mật khẩu không đúng.';
  if (code === 'VALIDATION_ERROR' || status === 400) return 'Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại.';
  return fallback;
}

export function isNetworkError(e: unknown): boolean {
  const err = e as { response?: unknown; message?: string };
  return !err?.response && (err?.message === 'Network Error' || (err?.message ?? '').includes('Network'));
}

export function networkMessage(): string {
  return 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng rồi thử lại.';
}
