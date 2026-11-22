import { Controller, Post, Get, Body, Req, Res, HttpCode, UseGuards, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, ChangePasswordDto, ForgotPasswordDto } from './auth.dto';
import { Public } from '../../common/public.decorator';
import { AuthenticatedOnly } from '../../common/authenticated-only.decorator';
import { CurrentUser } from '../../common/current-user.decorator';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { assertCsrfOrigin } from '../../common/csrf.util';
import { resolveClientIp } from '../../common/ip.util';

function refreshCookieOptions(
  sessionTtlHours: number,
  cookieSecure: boolean,
): { httpOnly: boolean; secure: boolean; sameSite: 'strict'; path: string; maxAge: number } {
  return {
    httpOnly: true,
    // 2.7: Cờ Secure rõ ràng theo cấu hình (mặc định true ở production).
    secure: cookieSecure,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: sessionTtlHours * 3600 * 1000,
  };
}

const REFRESH_COOKIE = 'ttwms_refresh';

function cookieOptions(config: ConfigService) {
  const hours = config.get<number>('sessionTtlHours') ?? 8;
  const secure = config.get<boolean>('cookieSecure') ?? process.env.NODE_ENV === 'production';
  return refreshCookieOptions(hours, secure);
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private config: ConfigService,
  ) {}

  @Public()
  @Post('login')
  // Ghi chú: giới hạn 5 lần/15 phút theo SỐ LẦN SAI do LoginThrottleService
  // (trong AuthService.login) thực thi, không đếm lần thành công để văn phòng
  // chung IP (NAT) không bị khóa oan. Throttler ở đây chỉ là lưới an toàn với
  // ngưỡng cao (100/phút) chống flood request, không thay ngưỡng nghiệp vụ.
  @Throttle({
    default: {
      limit: () => Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5) * 20,
      ttl: () => Number(process.env.LOGIN_WINDOW_MINUTES ?? 15) * 60 * 1000,
    },
    'login-ip': {
      limit: () => Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5) * 20,
      ttl: () => Number(process.env.LOGIN_WINDOW_MINUTES ?? 15) * 60 * 1000,
    },
    'login-user': {
      limit: () => Number(process.env.LOGIN_USER_MAX_ATTEMPTS ?? 20) * 5,
      ttl: () => Number(process.env.LOGIN_USER_WINDOW_MINUTES ?? 15) * 60 * 1000,
    },
  })
  @HttpCode(200)
  // 2.3: Mọi phản hồi chứa token/mật khẩu tạm đều đặt Cache-Control: no-store.
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đăng nhập' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công' })
  @ApiResponse({ status: 401, description: 'INVALID_CREDENTIALS' })
  @ApiResponse({ status: 403, description: 'ACCOUNT_LOCKED' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // IP client qua 1 hop Nginx đáng tin (trust proxy): req.ip đã loại XFF giả (thí nghiệm C).
    // Gọi thẳng backend:3000 (dev) có thể spoof XFF — chỉ dùng nội bộ, production đi qua Nginx.
    const ip = resolveClientIp(req);
    const ua = req.headers['user-agent'] as string | undefined;
    const result = await this.auth.login(dto.username, dto.password, ip, ua);
    res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions(this.config));
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }

  @AuthenticatedOnly()
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Làm mới phiên (xoay vòng refresh token)' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // 2.7: Chống CSRF cho cookie refresh: Origin/Referer phải khớp FRONTEND_URL.
    assertCsrfOrigin(req, this.config.get<string>('frontendUrl') ?? '');
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    const result = await this.auth.refresh(raw, resolveClientIp(req), req.headers['user-agent'] as string | undefined);
    res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions(this.config));
    return { accessToken: result.accessToken, expiresIn: result.expiresIn };
  }

  @AuthenticatedOnly()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Đăng xuất, thu hồi phiên hiện tại' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // 2.7: Chống CSRF cho cookie refresh: Origin/Referer phải khớp FRONTEND_URL.
    assertCsrfOrigin(req, this.config.get<string>('frontendUrl') ?? '');
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.auth.logout(raw, resolveClientIp(req), req.headers['user-agent'] as string | undefined);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    return;
  }

  @AuthenticatedOnly()
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Lấy thông tin tài khoản đang đăng nhập' })
  async me(@CurrentUser('id') id: string) {
    return this.auth.me(id);
  }

  @AuthenticatedOnly()
  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  @ApiOperation({ summary: 'Đổi mật khẩu, thu hồi các phiên khác' })
  async changePassword(@CurrentUser('id') id: string, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(id, dto.currentPassword, dto.newPassword);
    return;
  }

  @Public()
  @Post('forgot-password')
  @Throttle({
    default: {
      limit: () => Number(process.env.FORGOT_PASSWORD_MAX_PER_HOUR ?? 5),
      ttl: () => 60 * 60 * 1000,
    },
  })
  @HttpCode(202)
  @ApiOperation({ summary: 'Gửi yêu cầu cấp lại mật khẩu (luôn trả cùng một nội dung)' })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.auth.forgotPassword(dto.username, resolveClientIp(req));
  }
}
