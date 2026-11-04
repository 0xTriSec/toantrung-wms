import { ForbiddenException } from '@nestjs/common';

/** Chuẩn hóa origin để so sánh (`https://app.example.com:443` -> `https://app.example.com`). */
export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.origin.toLowerCase().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function allowedOrigins(frontendUrl: string): string[] {
  return (frontendUrl ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => normalizeOrigin(s))
    .filter((s): s is string => !!s);
}

export function isOriginAllowed(originOrReferer: string, frontendUrl: string): boolean {
  const origin = normalizeOrigin(originOrReferer);
  if (!origin) return false;
  return allowedOrigins(frontendUrl).includes(origin);
}

// 2.7: Chống CSRF cho cookie refresh trên /auth/refresh và /auth/logout.
// Cookie đã dùng SameSite=Strict + path hẹp, lớp này kiểm tra Origin/Referer khớp FRONTEND_URL.
// Client không phải trình duyệt (không gửi Origin/Referer, ví dụ test, mobile) thì cho qua.
export function assertCsrfOrigin(
  req: { headers?: Record<string, any> },
  frontendUrl: string,
): void {
  const origin = req.headers?.['origin'] as string | undefined;
  const referer = req.headers?.['referer'] as string | undefined;
  const candidate = origin ?? referer;
  if (!candidate) return;
  if (!isOriginAllowed(candidate, frontendUrl)) {
    throw new ForbiddenException({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Nguồn gốc yêu cầu không hợp lệ',
    });
  }
}
