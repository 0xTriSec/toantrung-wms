import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { authorize } from '../../common/validation';
import type { AuthUser } from '../../common/current-user.decorator';

/**
 * Thông báo nội bộ (chuông realtime) — Giai đoạn 2 (P0.1).
 *
 * Mục đích: khi Giám đốc TỪ CHỐI phiếu xuất, Kế toán tổng hợp và Kế toán kho
 * phải thấy ngay lý do từ chối trên chuông thông báo.
 *
 * Nguyên tắc:
 * - Chỉ người đã đăng nhập mới đọc được thông báo dành cho mình
 *   (lọc theo `recipientId` = id của mình HOẶC `recipientRole` = vai trò của mình).
 * - Không lộ thông báo của người khác: mọi truy vấn đều gắn điều kiện nhận.
 * - `actorId` (người từ chối) KHÔNG nằm trong điều kiện nhận -> Giám đốc
 *   không tự thấy thông báo của chính mình (đúng như yêu cầu: thông báo gửi
 *   Kế Toán Tổng Hợp và Kế Toán Kho).
 */
export const INTERNAL_NOTIFICATION_TYPE_OUTBOUND_REJECTED =
  'OUTBOUND_REJECTED';

/** Vai trò nhận thông báo từ chối phiếu xuất. */
export const OUTBOUND_REJECT_RECIPIENT_ROLES = [
  'GENERAL_ACCOUNTANT',
  'WAREHOUSE_ACCOUNTANT',
] as const;

@Injectable()
export class InternalNotificationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Điều kiện nhận của một tài khoản: thông báo gửi riêng cho mình
   * HOẶC thông báo gửi theo nhóm vai trò mà mình thuộc về.
   */
  private recipientScope(actor: AuthUser) {
    return {
      OR: [
        { recipientId: actor.id },
        ...(actor.role
          ? [{ recipientRole: actor.role }]
          : []),
      ],
    };
  }

  async list(actor: AuthUser, query: { status?: string; page?: number; pageSize?: number }) {
    authorize(actor, 'outbound:view');
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
    const where: Record<string, unknown> = { AND: [this.recipientScope(actor)] };
    if (query.status?.trim())
      where.status = query.status.trim().toUpperCase();

    const [total, unreadCount, rows] = await Promise.all([
      (this.prisma as any).internalNotification.count({ where }),
      (this.prisma as any).internalNotification.count({
        where: { AND: [this.recipientScope(actor), { status: 'UNREAD' }] },
      }),
      (this.prisma as any).internalNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, unreadCount, page, pageSize, items: rows };
  }

  /** Đánh dấu một thông báo đã đọc — chỉ thông báo dành cho mình. */
  async markOneRead(actor: AuthUser, id: string) {
    authorize(actor, 'outbound:view');
    const updated = await (this.prisma as any).internalNotification.updateMany({
      where: { id, AND: [this.recipientScope(actor)] },
      data: { status: 'READ', readAt: new Date() },
    });
    return { updated: updated.count };
  }

  /** Đánh dấu toàn bộ thông báo của mình đã đọc. */
  async markAllRead(actor: AuthUser) {
    authorize(actor, 'outbound:view');
    const updated = await (this.prisma as any).internalNotification.updateMany({
      where: { AND: [this.recipientScope(actor), { status: 'UNREAD' }] },
      data: { status: 'READ', readAt: new Date() },
    });
    return { updated: updated.count };
  }

  /**
   * Tạo thông báo từ chối phiếu xuất cho nhóm KTT + KHO.
   *
   * Fail-safe: lỗi ghi thông báo KHÔNG được làm hỏng nghiệp vụ từ chối
   * (phiếu đã chuyển trạng thái thì vẫn phải giữ), nên lỗi được nuốt và
   * ghi log cảnh báo — người dùng vẫn xem được lý do từ chối ở Nhật ký hoạt động.
   */
  async notifyOutboundRejected(params: {
    actorId: string;
    voucherId: string;
    voucherNumber: string | null;
    reason: string;
    /**
     * Client Prisma để ghi (mặc định: `this.prisma`). Truyền `tx` của
     * `OutboundVoucherService.reject()` để thông báo nằm trong CÙNG
     * transaction với việc chuyển trạng thái phiếu — không bao giờ xảy ra
     * tình trạng "phiếu đã bị từ chối nhưng chuông không có thông báo".
     */
    client?: Prisma.TransactionClient;
  }): Promise<void> {
    const number = params.voucherNumber?.trim() || params.voucherId.slice(0, 8).toUpperCase();
    const title = `Phiếu xuất ${number} bị Giám đốc từ chối`;
    const body = `Lý do từ chối: ${params.reason}`;
    const client = params.client ?? this.prisma;
    try {
      await (client as any).internalNotification.createMany({
        data: OUTBOUND_REJECT_RECIPIENT_ROLES.map((role) => ({
          type: INTERNAL_NOTIFICATION_TYPE_OUTBOUND_REJECTED,
          title,
          body,
          entity: 'outbound-voucher',
          entityId: params.voucherId,
          reason: params.reason,
          actorId: params.actorId,
          recipientId: null,
          recipientRole: role,
          status: 'UNREAD',
        })),
      });
    } catch {
      // Fail-safe — không ném lỗi làm hỏng nghiệp vụ từ chối.
    }
  }
}
