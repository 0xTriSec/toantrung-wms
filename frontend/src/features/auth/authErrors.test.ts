import { describe, it, expect } from 'vitest';
import { authErrorMessage, toApiError, isNetworkError, networkMessage } from './authErrors';

describe('authErrors helper (Giai doan C2)', () => {
  it('429 hoac TOO_MANY_ATTEMPTS tra tieng Viet thong nhat', () => {
    expect(authErrorMessage(429, undefined)).toBe('Thử quá nhiều lần. Vui lòng đợi rồi thử lại.');
    expect(authErrorMessage(400, 'TOO_MANY_ATTEMPTS')).toBe('Thử quá nhiều lần. Vui lòng đợi rồi thử lại.');
  });

  it('ACCOUNT_LOCKED va PASSWORD_CHANGE_REQUIRED co message rieng', () => {
    expect(authErrorMessage(403, 'ACCOUNT_LOCKED')).toBe('Tài khoản đã bị khóa hoặc ngừng sử dụng.');
    expect(authErrorMessage(403, 'PASSWORD_CHANGE_REQUIRED')).toBe('Bạn phải đổi mật khẩu trước khi tiếp tục.');
  });

  it('INVALID_CREDENTIALS va VALIDATION_ERROR map dung', () => {
    expect(authErrorMessage(401, 'INVALID_CREDENTIALS')).toBe('Tên đăng nhập hoặc mật khẩu không đúng.');
    expect(authErrorMessage(400, 'VALIDATION_ERROR')).toBe('Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại.');
  });

  it('2B: ma doi vai tro va trang thai map tieng Viet', () => {
    expect(authErrorMessage(403, 'CANNOT_CHANGE_OWN_ROLE')).toContain('Không được tự đổi vai trò');
    expect(authErrorMessage(403, 'STEP_UP_FAILED')).toBe('Mật khẩu xác nhận của người thao tác không đúng.');
    expect(authErrorMessage(409, 'LAST_GENERAL_ACCOUNTANT')).toContain('Kế toán tổng hợp');
    expect(authErrorMessage(409, 'ROLE_CHANGE_NOT_ALLOWED')).toContain('Nhà cung cấp');
    expect(authErrorMessage(409, 'INVALID_STATUS_TRANSITION')).toBe('Chuyển trạng thái tài khoản không hợp lệ.');
    expect(authErrorMessage(403, 'PASSWORD_EXPIRED')).toContain('Mật khẩu tạm đã hết hạn');
  });

  it('TOKEN_* co message rieng va khong roi vao INVALID_CREDENTIALS', () => {
    expect(authErrorMessage(401, 'TOKEN_EXPIRED')).toContain('hết hạn');
    expect(authErrorMessage(401, 'TOKEN_INVALID')).toContain('không hợp lệ');
    expect(authErrorMessage(401, 'REFRESH_TOKEN_INVALID')).toContain('Phiên làm việc đã hết');
    expect(authErrorMessage(401, 'TOKEN_EXPIRED')).not.toBe('Tên đăng nhập hoặc mật khẩu không đúng.');
  });

  it('toApiError boc tach status/code/message', () => {
    const e = { response: { status: 401, data: { code: 'INVALID_CREDENTIALS', message: 'Sai' } } };
    expect(toApiError(e)).toEqual({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Sai' });
  });

  it('loi mang nhan dien duoc va co message tieng Viet', () => {
    expect(isNetworkError({ message: 'Network Error' })).toBe(true);
    expect(isNetworkError({ response: { status: 500 } })).toBe(false);
    expect(networkMessage()).toContain('Không kết nối được máy chủ');
  });
});
