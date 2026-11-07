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
  if (code === 'TOKEN_EXPIRED') return 'Phiên đăng nhập đã hết hạn. Đang thử làm mới, nếu không được bạn đăng nhập lại.';
  if (code === 'TOKEN_INVALID') return 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.';
  if (code === 'REFRESH_TOKEN_INVALID') return 'Phiên làm việc đã hết. Vui lòng đăng nhập lại.';
  if (code === 'ACCOUNT_LOCKED') return 'Tài khoản đã bị khóa hoặc ngừng sử dụng.';
  if (code === 'PASSWORD_CHANGE_REQUIRED') return 'Bạn phải đổi mật khẩu trước khi tiếp tục.';
  if (code === 'PASSWORD_EXPIRED') return 'Mật khẩu tạm đã hết hạn. Vui lòng gửi yêu cầu cấp lại mới.';
  if (code === 'CANNOT_CHANGE_OWN_ROLE') return 'Không được tự đổi vai trò, tự khóa hoặc tự ngừng sử dụng chính mình.';
  if (code === 'STEP_UP_FAILED') return 'Mật khẩu xác nhận của người thao tác không đúng.';
  if (code === 'LAST_GENERAL_ACCOUNTANT') return 'Không thể thực hiện vì hệ thống phải còn ít nhất một Kế toán tổng hợp đang hoạt động.';
  if (code === 'ROLE_CHANGE_NOT_ALLOWED') return 'Không đổi giữa Nhà cung cấp và vai trò nội bộ, cũng không đổi partnerId.';
  if (code === 'INVALID_STATUS_TRANSITION') return 'Chuyển trạng thái tài khoản không hợp lệ.';
  if (code === 'USERNAME_EXISTS') return 'Tên đăng nhập đã tồn tại.';
  if (code === 'PARTNER_ALREADY_HAS_ACCOUNT') return 'Đối tượng nhập này đã có tài khoản.';
  if (code === 'REQUEST_ALREADY_DECIDED') return 'Yêu cầu đã được xử lý trước đó.';
  if (code === 'INVALID_CREDENTIALS' || status === 401) return 'Tên đăng nhập hoặc mật khẩu không đúng.';
  if (code === 'VALIDATION_ERROR' || status === 400) return 'Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại.';
  if (code === 'FORBIDDEN' || status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  return fallback;
}

export function isNetworkError(e: unknown): boolean {
  const err = e as { response?: unknown; message?: string };
  return !err?.response && (err?.message === 'Network Error' || (err?.message ?? '').includes('Network'));
}

export function networkMessage(): string {
  return 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng rồi thử lại.';
}
