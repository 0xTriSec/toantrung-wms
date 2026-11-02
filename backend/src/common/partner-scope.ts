import type { AuthUser } from './current-user.decorator';
import { ForbiddenException } from '@nestjs/common';

/** Phạm vi dữ liệu nhà cung cấp: module Supplier Portal bắt buộc dùng, không tin client. */
export function partnerScope(user: AuthUser): { partnerId: string } | Record<string, never> {
  if (user.role === 'SUPPLIER') {
    if (!user.partnerId) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Tài khoản nhà cung cấp thiếu mã đối tượng',
      });
    }
    return { partnerId: user.partnerId };
  }
  return {};
}
