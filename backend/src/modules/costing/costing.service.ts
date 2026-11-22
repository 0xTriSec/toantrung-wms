import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { validated } from '../../common/validation';
import type { AuthUser } from '../../common/current-user.decorator';
import {
  CostingOverviewQueryDto,
  CostingPreviewQueryDto,
} from './costing.dto';

function todayVn(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parsePrice(raw: string): Prisma.Decimal {
  const v = String(raw ?? '').trim();
  if (!/^(?:0|[1-9]\d{0,14})(?:\.\d{1,2})?$/.test(v)) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: 'Đơn giá mới phải là số >= 0, tối đa 2 số lẻ',
    });
  }
  return new Prisma.Decimal(v);
}

/**
 * UC10 read-only (additive, fail-safe).
 * - Chỉ ĐỌC tồn + đơn giá gần nhất, KHÔNG tự sửa sổ, KHÔNG ghi bút toán.
 * - Preview chỉ tính chênh lệch để KTT đối chiếu với Fast rồi làm tay bên ngoài.
 * - Quyền `costing:adjust` (Kế toán tổng hợp).
 */
@Injectable()
export class CostingService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(_actor: AuthUser, input: CostingOverviewQueryDto) {
    const q = validated(CostingOverviewQueryDto, input as unknown as Record<string, unknown>);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const prismaAny = this.prisma as unknown as {
      inventory: { findMany: (a: unknown) => Promise<Array<Record<string, unknown>>>; count: (a: unknown) => Promise<number> };
      warehouse: { findFirst: (a: unknown) => Promise<{ id: string } | null> };
      inventoryTransaction: { findMany: (a: unknown) => Promise<Array<Record<string, unknown>>> };
      material: { findMany: (a: unknown) => Promise<Array<{ code: string; name: string; unit: string }>> };
    };

    const where: Record<string, unknown> = {};
    if (q.materialCode?.trim()) where['materialCode'] = q.materialCode.trim().toUpperCase();
    if (q.warehouseCode?.trim()) {
      const w = await prismaAny.warehouse
        .findFirst({
          where: { OR: [{ id: q.warehouseCode.trim() }, { warehouseCode: q.warehouseCode.trim().toUpperCase() }] },
          select: { id: true },
        })
        .catch(() => null);
      if (!w) return { total: 0, page, pageSize, items: [], asOf: todayVn(), note: 'Không tìm thấy kho' };
      where['warehouseId'] = w.id;
    }

    let rows: Array<Record<string, unknown>> = [];
    let total = 0;
    try {
      [total, rows] = await Promise.all([
        prismaAny.inventory.count({ where }),
        prismaAny.inventory.findMany({
          where,
          include: {
            material: { select: { code: true, name: true, unit: true } },
            warehouse: { select: { warehouseCode: true } },
          },
          orderBy: [{ closingStock: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);
    } catch {
      return { total: 0, page, pageSize, items: [], asOf: todayVn(), note: 'Chưa đọc được tồn kho' };
    }

    const kw = q.q?.trim().toLowerCase();
    let filtered = rows;
    if (kw) {
      filtered = rows.filter((r) => {
        const m = r['material'] as { code?: string; name?: string } | undefined;
        const hay = `${String(r['materialCode'] ?? '')} ${String(m?.code ?? '')} ${String(m?.name ?? '')}`.toLowerCase();
        return hay.includes(kw);
      });
    }

    const codes = [...new Set(filtered.map((r) => String(r['materialCode'] ?? '')))].filter(Boolean);
    let lastPrice = new Map<string, { price: string; source: string }>();
    if (codes.length) {
      try {
        const txs = await prismaAny.inventoryTransaction.findMany({
          where: { materialCode: { in: codes }, unitPrice: { gt: 0 } },
          orderBy: [{ transactionDate: 'desc' }],
          take: codes.length * 5,
          select: { materialCode: true, unitPrice: true, sourceType: true },
        });
        for (const t of txs) {
          const code = String(t['materialCode'] ?? '');
          if (!code || lastPrice.has(code)) continue;
          const price = new Prisma.Decimal(t['unitPrice'] as never).toFixed(2);
          lastPrice.set(code, { price, source: String(t['sourceType'] ?? 'TRANSACTION') });
        }
      } catch {
        lastPrice = new Map();
      }
    }

    const items = filtered.map((r) => {
      const m = r['material'] as { code?: string; name?: string; unit?: string } | undefined;
      const wh = r['warehouse'] as { warehouseCode?: string } | undefined;
      const code = String(r['materialCode'] ?? m?.code ?? '');
      const closing = new Prisma.Decimal((r['closingStock'] as never) ?? 0);
      const lp = lastPrice.get(code);
      const stockValue = lp ? closing.mul(new Prisma.Decimal(lp.price)).toFixed(2) : null;
      const entry: Record<string, unknown> = {
        materialCode: code,
        closingStock: closing.toFixed(3),
      };
      if (m?.name) entry['materialName'] = m.name;
      if (m?.unit) entry['unit'] = m.unit;
      if (wh?.warehouseCode ?? q.warehouseCode) entry['warehouseCode'] = wh?.warehouseCode ?? q.warehouseCode?.trim().toUpperCase();
      if (lp) {
        entry['lastUnitPrice'] = lp.price;
        entry['stockValue'] = stockValue;
        entry['priceSource'] = lp.source;
      } else {
        entry['lastUnitPrice'] = null;
        entry['stockValue'] = null;
        entry['priceSource'] = null;
      }
      return entry;
    });

    return {
      total: kw ? filtered.length : total,
      page,
      pageSize,
      items,
      asOf: todayVn(),
      note: 'Chỉ đọc: tồn sổ + đơn giá gần nhất (không tự sửa sổ). Điều chỉnh giá cuối tháng làm ngoài Fast, chờ BA chốt Q14/Q29.',
    };
  }

  async preview(_actor: AuthUser, input: CostingPreviewQueryDto) {
    const q = validated(CostingPreviewQueryDto, input as unknown as Record<string, unknown>);
    const materialCode = String(q.materialCode ?? '').trim().toUpperCase();
    if (!materialCode) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_INPUT',
        message: 'Thiếu mã vật tư',
      });
    }
    const newPrice = parsePrice(String(q.newUnitPrice ?? ''));
    const prismaAny = this.prisma as unknown as {
      inventory: { findMany: (a: unknown) => Promise<Array<Record<string, unknown>>> };
      warehouse: { findFirst: (a: unknown) => Promise<{ id: string } | null> };
      inventoryTransaction: { findMany: (a: unknown) => Promise<Array<Record<string, unknown>>> };
      material: { findFirst: (a: unknown) => Promise<{ code: string; name: string } | null> };
    };

    const where: Record<string, unknown> = { materialCode };
    let warehouseCode: string | undefined;
    if (q.warehouseCode?.trim()) {
      const w = await prismaAny.warehouse
        .findFirst({
          where: { OR: [{ id: q.warehouseCode.trim() }, { warehouseCode: q.warehouseCode.trim().toUpperCase() }] },
          select: { id: true },
        })
        .catch(() => null);
      if (!w) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_INPUT',
          message: `Không tìm thấy kho ${q.warehouseCode.trim().toUpperCase()}`,
        });
      }
      where['warehouseId'] = w.id;
      warehouseCode = q.warehouseCode.trim().toUpperCase();
    }

    const [invRows, txRows, mat] = await Promise.all([
      prismaAny.inventory.findMany({ where }).catch(() => []),
      prismaAny.inventoryTransaction
        .findMany({
          where: { materialCode, unitPrice: { gt: 0 } },
          orderBy: [{ transactionDate: 'desc' }],
          take: 1,
          select: { unitPrice: true },
        })
        .catch(() => []),
      prismaAny.material.findFirst({ where: { code: materialCode }, select: { code: true, name: true } }).catch(() => null),
    ]);

    let closing = new Prisma.Decimal(0);
    for (const r of invRows) closing = closing.plus(new Prisma.Decimal((r['closingStock'] as never) ?? 0));

    const oldPrice = txRows.length
      ? new Prisma.Decimal(txRows[0]['unitPrice'] as never)
      : new Prisma.Decimal(0);
    const delta = newPrice.minus(oldPrice);
    const totalImpact = delta.mul(closing);

    const res: Record<string, unknown> = {
      materialCode,
      oldUnitPrice: oldPrice.toFixed(2),
      newUnitPrice: newPrice.toFixed(2),
      deltaPerUnit: delta.toFixed(2),
      closingStock: closing.toFixed(3),
      totalImpact: totalImpact.toFixed(2),
      applied: false,
      note: 'Preview only: KHÔNG ghi sổ. KTT đối chiếu với Fast rồi thực hiện tay; cần BA chốt Q14/Q29 mới được tự động hóa.',
    };
    if (mat?.name) res['materialName'] = mat.name;
    if (warehouseCode) res['warehouseCode'] = warehouseCode;
    return res;
  }
}
