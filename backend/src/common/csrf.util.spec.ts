import { ForbiddenException } from '@nestjs/common';
import { assertCsrfOrigin, isOriginAllowed } from './csrf.util';

describe('csrf.util (2.7)', () => {
  const frontendUrl = 'http://localhost:5173';

  it('cho qua khi khong co Origin/Referer (test, mobile)', () => {
    expect(() => assertCsrfOrigin({ headers: {} }, frontendUrl)).not.toThrow();
  });

  it('cho qua khi Origin khop FRONTEND_URL', () => {
    expect(() => assertCsrfOrigin({ headers: { origin: 'http://localhost:5173' } }, frontendUrl)).not.toThrow();
  });

  it('chan khi Origin la', () => {
    try {
      assertCsrfOrigin({ headers: { origin: 'https://evil.example.com' } }, frontendUrl);
      throw new Error('Phai nem loi nhung khong nem');
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as any).getResponse()).toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    }
  });

  it('dung Referer khi khong co Origin va chi chap nhan origin khop', () => {
    expect(isOriginAllowed('http://localhost:5173/some/page', frontendUrl)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com/', frontendUrl)).toBe(false);
    expect(() =>
      assertCsrfOrigin({ headers: { referer: 'https://evil.example.com/' } }, frontendUrl),
    ).toThrow(ForbiddenException);
  });
});
