import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator';

// Chặn mọi API (trừ đổi mật khẩu/xem thông tin/đăng xuất/làm mới)
// khi tài khoản có mustChangePassword = true.
// Theo auth-api.md: mã 403 PASSWORD_CHANGE_REQUIRED.
const ALLOWLIST = [
  { method: 'GET', path: '/api/v1/auth/me' },
  { method: 'POST', path: '/api/v1/auth/change-password' },
  { method: 'POST', path: '/api/v1/auth/logout' },
  { method: 'POST', path: '/api/v1/auth/refresh' },
];

@Injectable()
export class MustChangePasswordGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (!user?.mustChangePassword) return true;
    const method = (req.method ?? '').toUpperCase();
    const path = (req.path ?? req.url ?? '') as string;
    const allowed = ALLOWLIST.some((a) => a.method === method && path.startsWith(a.path));
    if (allowed) return true;
    throw new ForbiddenException({
      statusCode: 403,
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'Bạn phải đổi mật khẩu trước khi tiếp tục',
    });
  }
}
