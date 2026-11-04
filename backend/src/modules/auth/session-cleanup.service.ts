import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma.service';

// 2.4: Dọn phiên hết hạn / đã thu hồi quá hạn lưu vết (> SESSION_CLEANUP_RETENTION_DAYS, mặc định 30 ngày).
// Chạy định kỳ bằng setInterval (mặc định 60 phút), tránh phình bảng sessions.
@Injectable()
export class SessionCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionCleanupService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    const minutes = this.config.get<number>('sessionCleanupIntervalMinutes') ?? 60;
    if (minutes <= 0 || process.env.NODE_ENV === 'test') return;
    const ms = minutes * 60 * 1000;
    this.timer = setInterval(() => {
      void this.cleanup().catch((e) => this.logger.warn(`Dọn phiên thất bại: ${(e as Error).message}`));
    }, ms);
    // Không giữ process khi test / dev đóng app.
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async cleanup(now = new Date()): Promise<number> {
    const days = this.config.get<number>('sessionCleanupRetentionDays') ?? 30;
    const cutoff = new Date(now.getTime() - days * 24 * 3600 * 1000);
    // 2.4: Chỉ xóa phiên đã hết hạn quá hạn lưu vết HOẶC đã thu hồi quá hạn lưu vết.
    const result = await this.prisma.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
      },
    });
    if (result.count > 0) this.logger.log(`Đã dọn ${result.count} phiên cũ`);
    return result.count;
  }
}
