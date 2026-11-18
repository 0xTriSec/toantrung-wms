import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { authorize } from '../../common/validation';
import type { AuthUser } from '../../common/current-user.decorator';
import type { ListAuditLogsDto } from './audit-log.dto';

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthUser, query: ListAuditLogsDto) {
    authorize(actor, 'history:view');
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
    // Tìm theo số chứng từ (receiptNumber nằm trong detail JSON) + mã hành động/đối tượng.
    // Dùng SQL thô với detail::text ILIKE để Kế toán tổng hợp gõ "KTT-VERIFY-..." vẫn ra đúng dòng.
    const conds: Prisma.Sql[] = [];
    if (query.action?.trim()) {
      // FE gửi "cancel"/"edit"...; BE lưu "INBOUND_CANCEL"... nên lọc contains
      // để Kế toán tổng hợp lọc đúng hành động Sửa/Hủy/Xác nhận/Tạo.
      conds.push(Prisma.sql`action ILIKE ${'%' + query.action.trim() + '%'}`);
    }
    if (query.entity?.trim()) conds.push(Prisma.sql`entity = ${query.entity.trim()}`);
    if (query.entityId?.trim()) conds.push(Prisma.sql`entity_id = ${query.entityId.trim()}`);
    if (query.actorId?.trim()) conds.push(Prisma.sql`actor_id = ${query.actorId.trim()}`);
    if (query.q?.trim()) {
      const like = `%${query.q.trim()}%`;
      conds.push(
        Prisma.sql`(action ILIKE ${like} OR entity ILIKE ${like} OR entity_id ILIKE ${like} OR detail::text ILIKE ${like})`,
      );
    }
    const whereSql = conds.length ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}` : Prisma.empty;
    const countRows = await this.prisma.$queryRaw<Array<{ total: bigint }>>(
      Prisma.sql`SELECT COUNT(*)::bigint AS total FROM audit_logs ${whereSql}`,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const rows = await this.prisma.$queryRaw<Array<Record<string, unknown>>>(
      Prisma.sql`SELECT id, created_at AS "createdAt", action, entity, entity_id AS "entityId", actor_id AS "actorId", detail FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    );
    const actorIds = Array.from(
      new Set(rows.map((r) => r['actorId'] as string | null).filter(Boolean)),
    ) as string[];
    const accounts = actorIds.length
      ? await this.prisma.account.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, username: true, fullName: true },
        })
      : [];
    const actorMap = new Map(accounts.map((a) => [a.id, a]));
    const items = rows.map((r) => {
      const aid = (r['actorId'] as string | null) ?? null;
      const actorObj = aid ? actorMap.get(aid) : undefined;
      return {
        id: String(r['id']),
        createdAt: (r['createdAt'] as Date)?.toISOString?.() ?? String(r['createdAt'] ?? ''),
        action: String(r['action'] ?? ''),
        entity: (r['entity'] as string | null) ?? null,
        entityId: (r['entityId'] as string | null) ?? null,
        actorId: (r['actorId'] as string | null) ?? null,
        actorUsername: actorObj?.username ?? null,
        actorName: actorObj?.fullName ?? actorObj?.username ?? null,
        detail: (r['detail'] as unknown) ?? null,
      };
    });
    return { items, total, page, pageSize };
  }
}
