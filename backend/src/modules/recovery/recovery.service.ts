import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { ListRecoveryReturnsDto, RecoveryReturnResponseDto, RecoverySummaryDto } from './recovery.dto';

type ReturnRow = {
  id: string;
  returnNumber: string | null;
  returnDate: Date | string | null;
  status: string | null;
  note: string | null;
  returnWarehouse?: { warehouseCode?: string; warehouseName?: string } | null;
  project?: { code?: string; name?: string } | null;
  details: Array<{
    materialCode: string;
    reconciliationQuantity: unknown;
    materialCondition: string | null;
    note: string | null;
    material?: { name?: string; unit?: string } | null;
    batch?: { batchCode?: string | null } | null;
  }>;
};

function toIsoDate(v: Date | string | null): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v ?? '');
}

function toResponse(row: ReturnRow): RecoveryReturnResponseDto {
  return {
    id: row.id,
    ...(row.returnNumber ? { returnNumber: row.returnNumber } : {}),
    returnDate: toIsoDate(row.returnDate),
    status: String(row.status ?? 'PENDING_PROCESSING'),
    ...(row.returnWarehouse?.warehouseCode ? { warehouseCode: row.returnWarehouse.warehouseCode } : {}),
    ...(row.returnWarehouse?.warehouseName ? { warehouseName: row.returnWarehouse.warehouseName } : {}),
    ...(row.project?.code ? { projectCode: row.project.code } : {}),
    ...(row.project?.name ? { projectName: row.project.name } : {}),
    ...(row.note ? { note: row.note } : {}),
    lines: row.details
      .slice()
      .sort((a, b) => a.materialCode.localeCompare(b.materialCode))
      .map((line) => ({
        materialCode: line.materialCode,
        ...(line.material?.name ? { materialName: line.material.name } : {}),
        ...(line.material?.unit ? { unit: line.material.unit } : {}),
        ...(line.batch?.batchCode ? { lotCode: line.batch.batchCode } : {}),
        quantity: new Prisma.Decimal(line.reconciliationQuantity as never).toFixed(3),
        ...(line.materialCondition ? { materialCondition: line.materialCondition } : {}),
        ...(line.note ? { note: line.note } : {}),
      })),
  };
}

/**
 * UC07 read-only (additive, không sửa API cũ).
 * - Chỉ đọc bảng material_returns sẵn có (do Inventory Core ghi qua MATERIAL_RETURN).
 * - Không tạo/sửa/xóa phiếu, không ghi tồn — FE tự lọc kho THUHOI/RETURNS.
 * - Quyền `recovery:manage` (Kế toán kho + Kế toán tổng hợp).
 */
@Injectable()
export class RecoveryService {
  constructor(private readonly prisma: PrismaService) {}

  private buildWhere(query: ListRecoveryReturnsDto): Record<string, unknown> {
    const where: Record<string, unknown> = {};
    if (query.status?.trim()) where['status'] = query.status.trim();
    if (query.warehouseCode?.trim()) {
      where['returnWarehouse'] = {
        warehouseCode: query.warehouseCode.trim().toUpperCase(),
      };
    }
    if (query.q?.trim()) {
      where['returnNumber'] = { contains: query.q.trim(), mode: 'insensitive' };
    }
    return where;
  }

  async list(
    _actor: AuthUser,
    query: ListRecoveryReturnsDto,
  ): Promise<{ items: RecoveryReturnResponseDto[]; total: number; page: number; pageSize: number }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.buildWhere(query);
    const prismaAny = this.prisma as unknown as {
      materialReturn: {
        count: (a: unknown) => Promise<number>;
        findMany: (a: unknown) => Promise<ReturnRow[]>;
      };
    };
    const [total, rows] = await Promise.all([
      prismaAny.materialReturn.count({ where }).catch(() => 0),
      prismaAny.materialReturn
        .findMany({
          where,
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ returnDate: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        })
        .catch(() => []),
    ]);
    return { items: rows.map(toResponse), total, page, pageSize };
  }

  async findOne(_actor: AuthUser, id: string): Promise<RecoveryReturnResponseDto> {
    const prismaAny = this.prisma as unknown as {
      materialReturn: { findUnique: (a: unknown) => Promise<ReturnRow | null> };
    };
    const row = await prismaAny.materialReturn
      .findUnique({
        where: { id },
        include: {
          returnWarehouse: true,
          project: true,
          details: { include: { material: true, batch: true } },
        },
      })
      .catch(() => null);
    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy phiếu thu hồi',
      });
    }
    return toResponse(row);
  }

  async summary(_actor: AuthUser): Promise<RecoverySummaryDto> {
    void _actor;
    const prismaAny = this.prisma as unknown as {
      materialReturn: {
        count: (a: unknown) => Promise<number>;
        findMany: (a: unknown) => Promise<ReturnRow[]>;
        groupBy?: (a: unknown) => Promise<Array<{ status: string | null; _count: { _all: number } }>>;
      };
    };
    const [total, recent] = await Promise.all([
      prismaAny.materialReturn.count({}).catch(() => 0),
      prismaAny.materialReturn
        .findMany({
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ returnDate: 'desc' }, { id: 'asc' }],
          take: 5,
        })
        .catch(() => []),
    ]);
    let byStatus: Array<{ status: string; count: number }> = [];
    try {
      if (typeof prismaAny.materialReturn.groupBy === 'function') {
        const grouped = await prismaAny.materialReturn.groupBy({
          by: ['status'],
          _count: { _all: true },
        });
        byStatus = grouped.map((g) => ({
          status: String(g.status ?? 'PENDING_PROCESSING'),
          count: g._count._all,
        }));
      }
    } catch {
      byStatus = [];
    }
    return { total, byStatus, recent: recent.map(toResponse) };
  }
}
