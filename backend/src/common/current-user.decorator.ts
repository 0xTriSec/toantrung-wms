import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    if (!user) return null;
    if (data) return user[data];
    return user;
  },
);

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: string;
  partnerId: string | null;
  permissions: string[];
  mustChangePassword: boolean;
}
