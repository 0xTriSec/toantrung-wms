import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const ip =
      (req.ip as string | undefined) ??
      (Array.isArray(req.ips) ? req.ips[0] : undefined) ??
      'unknown';
    const raw = (req as any)?.body?.username;
    const username =
      typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    const url: string = (req as any)?.url ?? (req as any)?.originalUrl ?? '';
    if (username && url.includes('/auth/login')) {
      return `${ip}-${username}`;
    }
    return ip;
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
