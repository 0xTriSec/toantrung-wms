import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma.service';
import { describeIp, normalizeIp } from '../../common/ip.util';

export const SECURITY_ALERT_TYPE = 'LOGIN_FAILURE_BURST';
export const SECURITY_ALERT_STATUS_UNREAD = 'UNREAD';
export const SECURITY_ALERT_STATUS_READ = 'READ';

/**
 * Cảnh báo an ninh đăng nhập thất bại theo IP (chốt BA 22/11/2026).
 * - Ngưỡng/tái dùng cấu hình throttle sẵn có: LOGIN_MAX_ATTEMPTS / LOGIN_WINDOW_MINUTES.
 * - Nguồn đếm: bảng auth_events sẵn có (LOGIN_FAILED / LOGIN_SUCCESS), ngữ nghĩa reset
 *   khi có LOGIN_SUCCESS cùng IP giống LoginThrottleService để không lệch ngưỡng chặn.
 * - Bỏ qua IP null (không xác định). IP gateway Docker vẫn đếm/gộp nhưng ghi rõ
 *   ipKind=DOCKER_GATEWAY để KTT không nhầm là IP máy attacker.
 * - Chống spam: mỗi IP tối đa 1 cảnh báo UNREAD (unique index từng phần trong migration).
 *   Lần thất bại tiếp theo UPDATE cảnh báo đó, không INSERT mới.
 * - Không lưu mật khẩu/JWT/token: chỉ lưu ip, số lần, cửa sổ, mốc thời gian, danh sách username.
 */
@Injectable()
export class SecurityAlertService {
  constructor(
    private prisma: PrismaService,
    private config?: ConfigService,
  ) {}

  private get threshold(): number {
    return this.config?.get<number>('loginMaxAttempts') ?? 5;
  }

  private get windowMinutes(): number {
    return this.config?.get<number>('loginWindowMinutes') ?? 15;
  }

  /**
   * Đánh giá sau mỗi lần LOGIN_FAILED. Không ném lỗi để không chặn luồng đăng nhập.
   * Trả về cảnh báo nếu đã đạt ngưỡng, ngược lại null.
   */
  async evaluateAfterFailure(ipRaw?: string | null, usernameRaw?: string | null): Promise<any | null> {
    try {
      const ip = normalizeIp(ipRaw);
      if (!ip) return null;
      const windowMinutes = this.windowMinutes;
      const threshold = this.threshold;
      const since = new Date(Date.now() - windowMinutes * 60 * 1000);
      const lastSuccess = await (this.prisma as any).authEvent.findFirst({
        where: { type: 'LOGIN_SUCCESS', ip },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const from = lastSuccess && lastSuccess.createdAt > since ? lastSuccess.createdAt : since;
      const failureCount = await (this.prisma as any).authEvent.count({
        where: { type: 'LOGIN_FAILED', ip, createdAt: { gte: from } },
      });
      if (failureCount < threshold) return null;

      const username = (usernameRaw ?? '').trim().toLowerCase() || null;
      const now = new Date();
      const { ipKind } = describeIp(ip);
      const existing = await (this.prisma as any).securityAlert.findFirst({
        where: { ip, status: SECURITY_ALERT_STATUS_UNREAD },
      });
      if (existing) {
        const merged = Array.isArray(existing.usernames) ? [...existing.usernames] : [];
        if (username && !merged.includes(username)) {
          merged.push(username);
        }
        const usernames = merged.slice(-20);
        return (this.prisma as any).securityAlert.update({
          where: { id: existing.id },
          data: {
            failureCount,
            windowMinutes,
            lastSeenAt: now,
            usernames,
            ipKind,
          },
        });
      }
      try {
        return await (this.prisma as any).securityAlert.create({
          data: {
            type: SECURITY_ALERT_TYPE,
            ip,
            ipKind,
            failureCount,
            windowMinutes,
            firstSeenAt: from,
            lastSeenAt: now,
            usernames: username ? [username] : [],
            status: SECURITY_ALERT_STATUS_UNREAD,
          },
        });
      } catch (e: any) {
        // Đua đồng thời: 2 request cùng tạo UNREAD cho 1 IP -> unique vi phạm,
        // request thua UPDATE cảnh báo của request thắng (gộp, không spam).
        if (e?.code === 'P2002') {
          const winner = await (this.prisma as any).securityAlert.findFirst({
            where: { ip, status: SECURITY_ALERT_STATUS_UNREAD },
          });
          if (!winner) return null;
          const merged = Array.isArray(winner.usernames) ? [...winner.usernames] : [];
          if (username && !merged.includes(username)) merged.push(username);
          return (this.prisma as any).securityAlert.update({
            where: { id: winner.id },
            data: {
              failureCount,
              windowMinutes,
              lastSeenAt: now,
              usernames: merged.slice(-20),
              ipKind,
            },
          });
        }
        throw e;
      }
    } catch {
      // Không để lỗi cảnh báo chặn đăng nhập.
      return null;
    }
  }

  async listAlerts(query: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
    const status = String(query.status ?? '').trim().toUpperCase();
    const where: any = {};
    if (status === SECURITY_ALERT_STATUS_UNREAD || status === SECURITY_ALERT_STATUS_READ) {
      where.status = status;
    }
    const [total, unreadCount, rows] = await Promise.all([
      (this.prisma as any).securityAlert.count({ where }),
      (this.prisma as any).securityAlert.count({ where: { status: SECURITY_ALERT_STATUS_UNREAD } }),
      (this.prisma as any).securityAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, unreadCount, page, pageSize, items: rows };
  }

  /** Đánh dấu đã đọc 1 cảnh báo. BOLA: id là uuid nội bộ, không chứa accountId nên không lộ dữ liệu chéo. */
  async markRead(id: string, readById?: string) {
    return (this.prisma as any).securityAlert.update({
      where: { id },
      data: { status: SECURITY_ALERT_STATUS_READ, readAt: new Date(), readById: readById ?? null },
    });
  }

  async markAllRead(readById?: string) {
    const res = await (this.prisma as any).securityAlert.updateMany({
      where: { status: SECURITY_ALERT_STATUS_UNREAD },
      data: { status: SECURITY_ALERT_STATUS_READ, readAt: new Date(), readById: readById ?? null },
    });
    return { updated: res?.count ?? 0 };
  }
}
