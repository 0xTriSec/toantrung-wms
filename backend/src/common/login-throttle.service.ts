import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

/**
 * 3.1: Giới hạn đăng nhập theo SỐ LẦN SAI, không tính lần đăng nhập thành công.
 *
 * Vấn đề của cách tính bằng bộ đếm request thuần (đếm cả request thành công):
 * một văn phòng dùng chung một địa chỉ IP (NAT) sẽ bị khoá chỉ sau 5 lần
 * đăng nhập hợp lệ trong 15 phút. Bộ đếm ở đây chỉ tăng khi đăng nhập SAI,
 * và một lần đăng nhập thành công sẽ xoá bộ đếm (chứng minh người dùng nắm
 * được mật khẩu, nên không còn là người đang dò mật khẩu).
 *
 * Hai chiều giới hạn:
 * - Theo IP: chặn quét dò nhiều tài khoản từ một máy (LOGIN_MAX_ATTEMPTS).
 * - Theo tên đăng nhập: chặn dò một tài khoản từ nhiều IP (LOGIN_USER_MAX_ATTEMPTS),
 *   tính trên mọi IP nên chống được tấn công phân tán.
 *
 * Dữ liệu lưu trong bảng `auth_events` nên không mất khi khởi động lại
 * và dùng chung được khi chạy nhiều instance backend.
 */
@Injectable()
export class LoginThrottleService {
  constructor(
    private prisma: PrismaService,
    private config?: ConfigService,
  ) {}

  private get ipLimit(): number {
    return this.config?.get<number>('loginMaxAttempts') ?? 5;
  }

  private get ipWindowMinutes(): number {
    return this.config?.get<number>('loginWindowMinutes') ?? 15;
  }

  private get userLimit(): number {
    return this.config?.get<number>('loginUserMaxAttempts') ?? 20;
  }

  private get userWindowMinutes(): number {
    return this.config?.get<number>('loginUserWindowMinutes') ?? 15;
  }

  /** Số lần đăng nhập sai kể từ lần đăng nhập thành công gần nhất, trong cửa sổ thời gian. */
  private async countFailures(
    where: Prisma.AuthEventWhereInput,
    windowMinutes: number,
  ): Promise<number> {
    const since = new Date(Date.now() - windowMinutes * 60 * 1000);
    const lastSuccess = await this.prisma.authEvent.findFirst({
      where: { type: 'LOGIN_SUCCESS', ...where },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const from = lastSuccess && lastSuccess.createdAt > since ? lastSuccess.createdAt : since;
    return this.prisma.authEvent.count({
      where: { type: 'LOGIN_FAILED', ...where, createdAt: { gte: from } },
    });
  }

  /**
   * Kiểm tra trước khi xác thực mật khẩu. Ném 429 nếu đã vượt ngưỡng sai.
   * Gọi sớm để không tốn CPU băm mật khẩu (argon2) cho request bị chặn.
   */
  async assertNotBlocked(username: string, ip?: string | null): Promise<void> {
    const [userFailures, ipFailures] = await Promise.all([
      this.countFailures({ usernameAttempted: username }, this.userWindowMinutes),
      ip ? this.countFailures({ ip }, this.ipWindowMinutes) : Promise.resolve(0),
    ]);
    if (userFailures >= this.userLimit || ipFailures >= this.ipLimit) {
      throw new HttpException(
        {
          statusCode: 429,
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.',
        },
        429,
      );
    }
  }
}
