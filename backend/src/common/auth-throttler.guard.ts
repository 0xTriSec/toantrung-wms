import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerRequest } from '@nestjs/throttler';
import { sha256 } from '@nestjs/throttler/dist/hash';
import { normalizeIp } from './ip.util';

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  // 2.1: Hai lớp giới hạn cho /auth/login:
  // - login-ip: chặn quét từ một IP (LOGIN_MAX_ATTEMPTS / LOGIN_WINDOW_MINUTES).
  // - login-user: chặn dò một tài khoản từ nhiều IP gộp theo IP+username
  //   (LOGIN_USER_MAX_ATTEMPTS / LOGIN_USER_WINDOW_MINUTES), tránh khóa oan toàn hệ thống.
  // Các route khác chỉ chịu giới hạn 'default', không siết oan bằng login-ip/login-user.
  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const { context, throttler } = requestProps;
    if (throttler.name === 'login-ip' || throttler.name === 'login-user') {
      const req = context.switchToHttp().getRequest<Record<string, any>>();
      const url: string = (req as any)?.url ?? (req as any)?.originalUrl ?? '';
      if (!url.includes('/auth/login')) {
        return true;
      }
    }
    return super.handleRequest(requestProps);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    const raw =
      (req.ip as string | undefined) ??
      (Array.isArray(req.ips) ? req.ips[0] : undefined) ??
      'unknown';
    // Chuẩn hoá ::ffff: để cùng một client không bị tính 2 tracker khác nhau.
    return normalizeIp(raw) ?? 'unknown';
  }

  protected generateKey(context: ExecutionContext, tracker: string, name: string): string {
    if (name === 'login-user') {
      const req = context.switchToHttp().getRequest<Record<string, any>>();
      const raw = (req as any)?.body?.username;
      const username = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      const key = username ? `${tracker}|${username}` : tracker;
      return sha256(`login-user-${key}`);
    }
    if (name === 'login-ip') {
      return sha256(`login-ip-${tracker}`);
    }
    return super.generateKey(context, tracker, name);
  }

  protected async getErrorMessage(
    context: ExecutionContext,
    throttlerLimitDetail: unknown,
  ): Promise<string> {
    void context;
    void throttlerLimitDetail;
    return 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.';
  }
}
