import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AUTHENTICATED_ONLY_KEY } from './authenticated-only.decorator';
import { PERMISSIONS_KEY } from './require-permissions.decorator';
import { AuthController } from '../modules/auth/auth.controller';
import { UserRoleController, RoleReadController } from '../modules/user-role/user-role.controller';

// 1.1: Tự động duyệt toàn bộ route, mỗi route phải có đúng một dấu hiệu:
// @Public() hoặc @RequirePermissions(...) hoặc @AuthenticatedOnly().
// Thiếu cả ba hoặc thừa (2 dấu cùng lúc) đều bị coi là lỗi cấu hình.
describe('PermissionsGuard từ chối mặc định (Giai đoạn 1.1)', () => {
  const reflector = new Reflector();
  const controllers = [AuthController, UserRoleController, RoleReadController];

  it('mọi route đều có đúng một dấu hiệu phân quyền', () => {
    const violations: string[] = [];
    for (const ctrl of controllers) {
      const proto = ctrl.prototype;
      const methods = Object.getOwnPropertyNames(proto).filter((m) => m !== 'constructor');
      for (const m of methods) {
        const handler = (proto as any)[m];
        if (typeof handler !== 'function') continue;
        const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, ctrl]);
        const isAuthOnly = reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY_KEY, [handler, ctrl]);
        const required = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [handler, ctrl]);
        const hasPerm = !!required && required.length > 0;
        const count = [!!isPublic, !!isAuthOnly, hasPerm].filter(Boolean).length;
        if (count !== 1) {
          violations.push(
            `${ctrl.name}.${m}: public=${!!isPublic} authOnly=${!!isAuthOnly} perms=${JSON.stringify(required)}`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('AuthController: login/forgot-password là Public, còn lại là AuthenticatedOnly', () => {
    const proto: any = AuthController.prototype;
    // Kiểm tra trực tiếp metadata trên handler để tránh nhầm với cấu hình class
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.login)).toBe(true);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.forgotPassword)).toBe(true);
    expect(Reflect.getMetadata(AUTHENTICATED_ONLY_KEY, proto.refresh)).toBe(true);
    expect(Reflect.getMetadata(AUTHENTICATED_ONLY_KEY, proto.logout)).toBe(true);
    expect(Reflect.getMetadata(AUTHENTICATED_ONLY_KEY, proto.me)).toBe(true);
    expect(Reflect.getMetadata(AUTHENTICATED_ONLY_KEY, proto.changePassword)).toBe(true);
  });

  it('UserRoleController: yêu cầu user:manage ở cấp class', () => {
    const required = reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      UserRoleController.prototype.list,
      UserRoleController,
    ]);
    expect(required).toContain('user:manage');
  });
});
