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
