import { Injectable, CanActivate, ExecutionContext, ForbiddenException, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from './require-permissions.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AUTHENTICATED_ONLY_KEY } from './authenticated-only.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isAuthOnly = this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const hasPerm = !!required && required.length > 0;
    // Từ chối mặc định: mỗi endpoint phải có đúng một dấu hiệu
    const count = [!!isPublic, !!isAuthOnly, hasPerm].filter(Boolean).length;
    if (count !== 1) {
      const req = context.switchToHttp().getRequest();
      this.logger.warn(
        `Endpoint thiếu khai báo quyền: ${req?.method} ${req?.url} (public=${!!isPublic}, authOnly=${!!isAuthOnly}, perms=${JSON.stringify(required)})`,
      );
      throw new ForbiddenException({ statusCode: 403, code: 'FORBIDDEN', message: 'Không đủ quyền' });
    }
    if (isPublic) return true;
    if (isAuthOnly) {
      // me/change-password đã qua JwtAuthGuard nên có req.user.
      // refresh/logout dùng cookie refresh token nên chưa có req.user ở tầng guard,
      // service sẽ kiểm tra cookie và trả 401 nếu sai. Guard chỉ xác nhận đã khai báo.
      return true;
    }
    const { user } = context.switchToHttp().getRequest();
    const userPermissions: string[] = user?.permissions ?? [];
    const ok = required.every((p) => userPermissions.includes(p));
    if (!ok) {
      throw new ForbiddenException({ statusCode: 403, code: 'FORBIDDEN', message: 'Không đủ quyền' });
    }
    return true;
  }
}
