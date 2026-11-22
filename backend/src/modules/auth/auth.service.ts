import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { hashPassword, verifyPassword, getDummyHash } from '../../common/password.util';
import { LoginThrottleService } from '../../common/login-throttle.service';
import { SecurityAlertService } from '../security-alert/security-alert.service';

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private loginThrottle?: LoginThrottleService,
    private securityAlerts?: SecurityAlertService,
  ) {}

  private get accessTtl(): number {
    return this.config.get<number>('accessTokenTtlSeconds') ?? 900;
  }

  private get sessionTtlHours(): number {
    return this.config.get<number>('sessionTtlHours') ?? 8;
  }

  private get tempPasswordTtlHours(): number {
    return this.config.get<number>('tempPasswordTtlHours') ?? 24;
  }

  private get refreshReuseGraceSeconds(): number {
    return this.config.get<number>('refreshReuseGraceSeconds') ?? 10;
  }

  private signAccess(accountId: string, role: string, partnerId: string | null) {
    return this.jwt.sign({ sub: accountId, role, partnerId });
  }

  private async buildUserPayload(accountId: string) {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
    if (!account) return null;
    return {
      id: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role.code,
      partnerId: account.partnerId,
      status: account.status,
      mustChangePassword: account.mustChangePassword,
      permissions: account.role.permissions.map((rp) => rp.permission.code),
    };
  }

  private async recordEvent(data: {
    type: string;
    accountId?: string | null;
    usernameAttempted?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    detail?: any;
  }) {
    try {
      await this.prisma.authEvent.create({
        data: {
          type: data.type,
          accountId: data.accountId ?? null,
          usernameAttempted: data.usernameAttempted ?? null,
          ip: data.ip ?? null,
          userAgent: data.userAgent ?? null,
          detail: data.detail ?? undefined,
        },
      });
    } catch {
      // Không để lỗi ghi log chặn luồng đăng nhập
    }
  }

  async login(usernameRaw: string, password: string, ip?: string | null, userAgent?: string) {
    const username = usernameRaw.trim().toLowerCase();
    // 2.1 (sửa bug đếm cả lần thành công): chặn sớm nếu vượt ngưỡng SỐ LẦN SAI.
    // Bộ đếm chỉ tăng khi sai (LOGIN_FAILED) và reset khi thành công, nên văn phòng
    // chung IP (NAT) đăng nhập hợp lệ nhiều lần không bị khóa oan.
    if (this.loginThrottle) {
      await this.loginThrottle.assertNotBlocked(username, ip);
    }
    const account = await this.prisma.account.findUnique({
      where: { username },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });

    if (!account) {
      // So khớp giả để thời gian phản hồi đồng đều, chống dò tài khoản
      await verifyPassword(await getDummyHash(), password);
      await this.recordEvent({
        type: 'LOGIN_FAILED',
        usernameAttempted: username,
        ip,
        userAgent,
        detail: { reason: 'INVALID_CREDENTIALS' },
      });
      // Cảnh báo brute-force theo IP (không chặn luồng đăng nhập, không đổi API).
      await this.securityAlerts?.evaluateAfterFailure(ip, username);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Tên đăng nhập hoặc mật khẩu không đúng',
      });
    }

    const ok = await verifyPassword(account.passwordHash, password);
    if (!ok) {
      await this.recordEvent({
        type: 'LOGIN_FAILED',
        accountId: account.id,
        usernameAttempted: username,
        ip,
        userAgent,
        detail: { reason: 'INVALID_CREDENTIALS' },
      });
      // Cảnh báo brute-force theo IP (không chặn luồng đăng nhập, không đổi API).
      await this.securityAlerts?.evaluateAfterFailure(ip, username);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Tên đăng nhập hoặc mật khẩu không đúng',
      });
    }

    // Kiểm tra trạng thái SAU khi khớp mật khẩu để không lộ tài khoản bị khóa
    if (account.status !== 'ACTIVE') {
      await this.recordEvent({
        type: 'LOGIN_FAILED',
        accountId: account.id,
        usernameAttempted: username,
        ip,
        userAgent,
        detail: { reason: account.status === 'LOCKED' ? 'ACCOUNT_LOCKED' : 'ACCOUNT_DISABLED' },
      });
      // Cảnh báo brute-force theo IP (không chặn luồng đăng nhập, không đổi API).
      await this.securityAlerts?.evaluateAfterFailure(ip, username);
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản đã bị khóa hoặc ngừng sử dụng',
      });
    }

    // 2.3: Mật khẩu tạm hết hạn thì chặn đăng nhập, yêu cầu gửi yêu cầu mới (403 PASSWORD_EXPIRED).
    if (
      account.mustChangePassword &&
      account.tempPasswordExpiresAt &&
      account.tempPasswordExpiresAt.getTime() < Date.now()
    ) {
      await this.recordEvent({
        type: 'LOGIN_FAILED',
        accountId: account.id,
        usernameAttempted: username,
        ip,
        userAgent,
        detail: { reason: 'PASSWORD_EXPIRED' },
      });
      // Cảnh báo brute-force theo IP (không chặn luồng đăng nhập, không đổi API).
      await this.securityAlerts?.evaluateAfterFailure(ip, username);
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PASSWORD_EXPIRED',
        message: 'Mật khẩu tạm đã hết hạn, vui lòng gửi yêu cầu cấp lại mới',
      });
    }

    const familyId = randomBytes(16).toString('hex');
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlHours * 3600 * 1000);
    await this.prisma.session.create({
      data: {
        accountId: account.id,
        refreshTokenHash: hashRefreshToken(refreshToken),
        familyId,
        userAgent: userAgent ?? null,
        ip: ip ?? null,
        expiresAt,
      },
    });
    await this.prisma.account.update({
      where: { id: account.id },
      data: { lastLoginAt: new Date() },
    });
    // Ghi cả usernameAttempted để LoginThrottleService tính "số lần sai kể từ
    // lần thành công gần nhất" được đúng. Thiếu trường này, lần thành công
    // không bao giờ được tìm thấy và văn phòng chung IP bị khóa oan.
    await this.recordEvent({
      type: 'LOGIN_SUCCESS',
      accountId: account.id,
      usernameAttempted: username,
      ip,
      userAgent,
    });

    const accessToken = this.signAccess(account.id, account.role.code, account.partnerId);
    const user = {
      id: account.id,
      username: account.username,
      fullName: account.fullName,
      role: account.role.code,
      partnerId: account.partnerId,
      permissions: account.role.permissions.map((rp) => rp.permission.code),
      mustChangePassword: account.mustChangePassword,
    };
    return { accessToken, expiresIn: this.accessTtl, user, refreshToken };
  }

  async refresh(refreshTokenRaw: string | undefined, ip?: string | null, userAgent?: string) {
    if (!refreshTokenRaw) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Phiên làm việc không hợp lệ',
      });
    }
    const hash = hashRefreshToken(refreshTokenRaw);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { account: { include: { role: true } } },
    });
    if (!session) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Phiên làm việc không hợp lệ',
      });
    }
    // Phát hiện dùng lại token đã xoay vòng -> thu hồi cả nhóm phiên.
    // 2.4: Ân hạn ngắn cho 2 tab cùng refresh: nếu token vừa xoay vòng trong
    // REFRESH_REUSE_GRACE_SECONDS thì không coi là đánh cắp (không thu hồi cả họ,
    // không ghi sự kiện), chỉ từ chối request trùng.
    if (session.revokedAt) {
      const rotatedAtMs = session.rotatedAt?.getTime() ?? session.revokedAt.getTime();
      const ageSec = (Date.now() - rotatedAtMs) / 1000;
      if (ageSec <= this.refreshReuseGraceSeconds) {
        throw new UnauthorizedException({
          statusCode: 401,
          code: 'REFRESH_TOKEN_INVALID',
          message: 'Phiên làm việc không hợp lệ',
        });
      }
      await this.prisma.session.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.recordEvent({
        type: 'REFRESH_REUSE_DETECTED',
        accountId: session.accountId,
        ip,
        userAgent,
        detail: { familyId: session.familyId },
      });
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Phiên làm việc không hợp lệ',
      });
    }
    if (session.expiresAt.getTime() < Date.now()) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'REFRESH_TOKEN_INVALID',
        message: 'Phiên làm việc đã hết hạn',
      });
    }
    if (session.account.status !== 'ACTIVE') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản đã bị khóa hoặc ngừng sử dụng',
      });
    }
    // Xoay vòng: thu hồi token cũ, cấp token mới cùng family
    const now = new Date();
    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: now, rotatedAt: now },
    });
    const newRefresh = generateRefreshToken();
    const expiresAt = new Date(Date.now() + this.sessionTtlHours * 3600 * 1000);
    await this.prisma.session.create({
      data: {
        accountId: session.accountId,
        refreshTokenHash: hashRefreshToken(newRefresh),
        familyId: session.familyId,
        userAgent: userAgent ?? session.userAgent,
        ip: ip ?? session.ip,
        expiresAt,
      },
    });
    const accessToken = this.signAccess(
      session.accountId,
      session.account.role.code,
      session.account.partnerId,
    );
    return { accessToken, expiresIn: this.accessTtl, refreshToken: newRefresh };
  }

  async logout(refreshTokenRaw: string | undefined, ip?: string | null, userAgent?: string) {
    if (!refreshTokenRaw) return;
    const hash = hashRefreshToken(refreshTokenRaw);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: hash } });
    if (session && !session.revokedAt) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      await this.recordEvent({ type: 'LOGOUT', accountId: session.accountId, ip, userAgent });
    }
  }

  async me(accountId: string) {
    const user = await this.buildUserPayload(accountId);
    if (!user) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'TOKEN_INVALID',
        message: 'Phiên đăng nhập không hợp lệ',
      });
    }
    return { user };
  }

  async changePassword(accountId: string, currentPassword: string, newPassword: string) {
    const minLen = this.config.get<number>('passwordMinLength') ?? 10;
    const maxLen = this.config.get<number>('passwordMaxLength') ?? 128;
    if (newPassword.length < minLen) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Mật khẩu phải có ít nhất ${minLen} ký tự`,
      });
    }
    if (newPassword.length > maxLen || currentPassword.length > maxLen) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Mật khẩu tối đa ${maxLen} ký tự`,
      });
    }
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'TOKEN_INVALID',
        message: 'Phiên đăng nhập không hợp lệ',
      });
    }
    const ok = await verifyPassword(account.passwordHash, currentPassword);
    if (!ok) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Mật khẩu hiện tại không đúng',
      });
    }
    if (newPassword.toLowerCase() === account.username.toLowerCase()) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Mật khẩu không được trùng tên đăng nhập',
      });
    }
    await this.prisma.account.update({
      where: { id: accountId },
      data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, tempPasswordExpiresAt: null },
    });
    // Thu hồi mọi phiên khác
    await this.prisma.session.updateMany({
      where: { accountId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.recordEvent({ type: 'PASSWORD_CHANGED', accountId });
  }

  async forgotPassword(usernameRaw: string, ip?: string | null) {
    const username = usernameRaw.trim().toLowerCase();
    const account = await this.prisma.account.findUnique({ where: { username } });
    if (account && account.status === 'ACTIVE') {
      const existing = await this.prisma.passwordResetRequest.findFirst({
        where: { accountId: account.id, status: 'PENDING' },
      });
      if (!existing) {
        await this.prisma.passwordResetRequest.create({
          data: { accountId: account.id, requestIp: ip ?? null },
        });
        await this.recordEvent({ type: 'PASSWORD_RESET_REQUESTED', accountId: account.id, ip });
      }
    }
    // Luôn trả cùng một nội dung để chống dò tài khoản
    return { message: 'Yêu cầu đã được gửi đến Kế toán tổng hợp' };
  }
}
