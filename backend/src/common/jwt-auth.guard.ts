import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AUTHENTICATED_ONLY_KEY } from './authenticated-only.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    // 1.1: refresh/logout dùng cookie refresh token, không dùng Bearer.
    // Cho qua Jwt ở tầng global, service sẽ kiểm tra cookie và trả 401 nếu sai.
    // me/change-password vẫn bắt buộc Bearer nên đi tiếp super.canActivate.
    const isAuthOnly = this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isAuthOnly) {
      const req = context.switchToHttp().getRequest();
      const url: string = (req?.url ?? req?.originalUrl ?? '') as string;
      if (url.includes('/auth/refresh') || url.includes('/auth/logout')) return true;
    }
    return super.canActivate(context);
  }

  handleRequest(err: any, user: any, info: any) {
    if (err || !user) {
      const message = info?.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID';
      throw new UnauthorizedException({ statusCode: 401, code: message, message: 'Phiên đăng nhập không hợp lệ' });
    }
    return user;
  }
}
