import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { PrismaInventoryAdapter } from '../ai-assistant/tools/adapters/prisma-inventory.adapter';
import { resolveObservationWindow } from './observation';
import {
  buildPeriodHighlights,
  buildPeriodNarrative,
  buildRestockHighlights,
  buildRestockNarrative,
} from './template';

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

interface CacheEntry {
  expires: number;
  data: unknown;
}

const TTL_MS = 60_000;

function keyOf(prefix: string, obj: Record<string, unknown>): string {
  return `${prefix}:${JSON.stringify(obj)}`;
}

/**
 * AiReportService — CODE TÍNH SỐ, AI chỉ tùy chọn.
 * Tái dùng PrismaInventoryAdapter (đường đọc posted-only đã kiểm chứng),
 * KHÔNG sửa API cũ, chỉ thêm endpoint mới qua AiReportController.
 */
@Injectable()
export class AiReportService {
  private readonly logger = new Logger(AiReportService.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly prisma: PrismaService) {}

  private getCache<T>(key: string): T | null {
    const e = this.cache.get(key);
    if (!e) return null;
    if (Date.now() > e.expires) {
      this.cache.delete(key);
      return null;
    }
    return e.data as T;
  }

  private setCache(key: string, data: unknown): void {
    this.cache.set(key, { expires: Date.now() + TTL_MS, data });
    if (this.cache.size > 200) {
      const first = this.cache.keys().next().value as string | undefined;
      if (first) this.cache.delete(first);
    }
  }

  private adapter(): PrismaInventoryAdapter {
    return new PrismaInventoryAdapter(this.prisma);
  }

  async inventorySummary(params: {
    from?: string;
    to?: string;
    warehouseCode?: string;
    materialCode?: string;
    page?: number;
    pageSize?: number;
  }) {
    const to = params.to?.trim() || toVnDate(new Date());
    const from = params.from?.trim() || to;
    const cacheKey = keyOf('inv', { from, to, ...params });
    const cached = this.getCache(cacheKey);
    if (cached) return cached as Record<string, unknown>;

    const adapter = this.adapter();
    const raw = await adapter.getPeriodSummary({
      from,
      to,
      warehouseCode: params.warehouseCode?.trim().toUpperCase() || undefined,
      materialCode: params.materialCode?.trim().toUpperCase() || undefined,
    });
    const groups = raw.groups ?? [];
    const highlights = buildPeriodHighlights(groups as never[], { from: raw.from ?? from, to: raw.to ?? to });
    const narrative = buildPeriodNarrative(groups as never[], { from: raw.from ?? from, to: raw.to ?? to });

    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize ?? 20) || 20));
    const total = groups.length;
    const items = groups.slice((page - 1) * pageSize, page * pageSize);
    const negative = groups.filter((g) => Number.parseFloat(String(g.closing)) < 0).length;

    const result = {
      period: { from: raw.from ?? from, to: raw.to ?? to },
      asOf: raw.asOf,
      total,
      page,
      pageSize,
      negativeCount: negative,
      highlights,
      narrative,
      aiEnabled: process.env.AI_REPORT_AI_ENABLED === 'true',
      items,
      updatedAt: new Date().toISOString(),
    };
    this.setCache(cacheKey, result);
    return result;
  }

  async restockSuggestions(params: {
    warehouseCode?: string;
    materialCode?: string;
    status?: string;
    page?: number;
    pageSize?: number;
    q?: string;
  }) {
    const window = resolveObservationWindow();
    const cacheKey = keyOf('restock', { ...params, window });
    const cached = this.getCache(cacheKey);
    if (cached) return cached as Record<string, unknown>;

    const adapter = this.adapter();
    let raw: Awaited<ReturnType<PrismaInventoryAdapter['getLowStockAlerts']>>;
    try {
      raw = await adapter.getLowStockAlerts({
        from: window.from,
        to: window.to,
        warehouseCode: params.warehouseCode?.trim().toUpperCase() || undefined,
        materialCode: params.materialCode?.trim().toUpperCase() || undefined,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'không đọc được dữ liệu tồn kho';
      this.logger.warn(`restock failed: ${msg}`);
      throw Object.assign(new Error(`Không tổng hợp được gợi ý nhập kho: ${msg}. Hãy thử lại hoặc nới bộ lọc kho/mã.`), {
        status: 503,
        code: 'AI_REPORT_UNAVAILABLE',
      });
    }
    const items = ((raw.items ?? []) as unknown as Array<Record<string, string | null>>);
    const q = (params.q ?? '').trim().toLowerCase();
    const filtered = items.filter((x) => {
      if (params.status && String(x.status) !== params.status) return false;
      if (!q) return true;
      return `${x.warehouseCode ?? ''} ${x.materialCode ?? ''}`.toLowerCase().includes(q);
    });
    const countBy = (s: string) => filtered.filter((x) => String(x.status) === s).length;
    const kpi = {
      total: filtered.length,
      outOfStock: countBy('HẾT HÀNG') + countBy('Hết hàng – chưa phát sinh xuất'),
      below: countBy('Dưới ngưỡng'),
      soon: countBy('Sắp chạm ngưỡng'),
      safe: countBy('An toàn'),
      watch: filtered.length - countBy('HẾT HÀNG') - countBy('Hết hàng – chưa phát sinh xuất') - countBy('Dưới ngưỡng') - countBy('Sắp chạm ngưỡng') - countBy('An toàn'),
      recovered: countBy('Thu hồi – theo dõi tồn'),
    };
    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize ?? 20) || 20));
    const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
    const highlights = buildRestockHighlights(items as never[], String(raw.monthsObserved ?? ''));
    const narrative = buildRestockNarrative(items as never[], String(raw.monthsObserved ?? ''), {
      from: raw.from ?? window.from,
      to: raw.to ?? window.to,
    });
    const result = {
      window: { from: raw.from ?? window.from, to: raw.to ?? window.to, monthsObserved: String(raw.monthsObserved ?? '') },
      asOf: raw.asOf,
      total: filtered.length,
      page,
      pageSize,
      kpi,
      highlights,
      narrative,
      aiEnabled: process.env.AI_REPORT_AI_ENABLED === 'true',
      items: pageItems,
      updatedAt: new Date().toISOString(),
    };
    this.setCache(cacheKey, result);
    return result;
  }

  async reuseSuggestions(params: { warehouseCode?: string; materialCode?: string; q?: string; page?: number; pageSize?: number }) {
    const cacheKey = keyOf('reuse', params);
    const cached = this.getCache(cacheKey);
    if (cached) return cached as Record<string, unknown>;
    const adapter = this.adapter();
    const raw = await adapter.listReusableRecovered({
      warehouseCode: params.warehouseCode?.trim().toUpperCase() || undefined,
      materialCode: params.materialCode?.trim().toUpperCase() || undefined,
      limit: 100,
    });
    const q = (params.q ?? '').trim().toLowerCase();
    let items = (raw.items ?? []) as Array<Record<string, string>>;
    if (q) items = items.filter((x) => `${x.warehouseCode ?? ''} ${x.materialCode ?? ''} ${x.materialName ?? ''}`.toLowerCase().includes(q));
    // Ghép R_ -> mã gốc (quy tắc rõ ràng duy nhất: tiền tố R_).
    const enriched = items.map((x) => {
      const code = String(x.materialCode ?? '');
      const baseCode = code.startsWith('R_') ? code.slice(2) : null;
      return { ...x, baseCode, canCompensate: null as boolean | null, qcBadge: String(x.condition ?? 'CHUA_QC') === 'CHUA_QC' ? 'Chưa QC' : 'Đã đạt QC' };
    });
    // Đánh dấu "Có thể bù cho mã đang thiếu" khi mã gốc tồn tại trong materials (không đoán bừa).
    const baseCodes = Array.from(new Set(enriched.map((x) => x.baseCode).filter(Boolean))) as string[];
    let existing = new Set<string>();
    if (baseCodes.length) {
      try {
        const rows = await (this.prisma as unknown as { material: { findMany: (a: unknown) => Promise<Array<{ code: string }>> } }).material.findMany({
          where: { code: { in: baseCodes } },
          select: { code: true },
        });
        existing = new Set(rows.map((r) => r.code));
      } catch {
        existing = new Set();
      }
    }
    const finalItems = enriched.map((x) => ({ ...x, canCompensate: x.baseCode ? existing.has(x.baseCode) : null }));
    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize ?? 20) || 20));
    const result = {
      total: finalItems.length,
      page,
      pageSize,
      asOf: raw.asOf,
      items: finalItems.slice((page - 1) * pageSize, page * pageSize),
      note: 'DB chưa có cột QC riêng: hiển thị tất cả mã tồn > 0 ở kho thu hồi, badge Chưa QC/Đã đạt QC, cần BA xác nhận quy tắc đủ điều kiện tái sử dụng.',
      updatedAt: new Date().toISOString(),
    };
    this.setCache(cacheKey, result);
    return result;
  }

  async activityLog(params: { action?: string; entity?: string; actorId?: string; q?: string; from?: string; to?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(params.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(params.pageSize ?? 20) || 20));
    const where: Record<string, unknown> = {};
    if (params.action?.trim()) where.action = { contains: params.action.trim(), mode: 'insensitive' };
    if (params.entity?.trim()) where.entity = params.entity.trim();
    if (params.actorId?.trim()) where.actorId = params.actorId.trim();
    if (params.from || params.to) {
      const createdAt: Record<string, Date> = {};
      if (params.from) createdAt.gte = new Date(`${params.from}T00:00:00+07:00`);
      if (params.to) createdAt.lte = new Date(`${params.to}T23:59:59.999+07:00`);
      where.createdAt = createdAt;
    }
    // q: lọc theo mã chứng từ (entityId) — dùng contains thay vì raw SQL để giữ additive.
    if (params.q?.trim()) where.entityId = { contains: params.q.trim(), mode: 'insensitive' };
    const prismaAny = this.prisma as unknown as {
      auditLog: { count: (a: unknown) => Promise<number>; findMany: (a: unknown) => Promise<Array<Record<string, unknown>>> };
      account: { findMany: (a: unknown) => Promise<Array<{ id: string; username: string; fullName: string }>> };
    };
    const [total, rows] = await Promise.all([
      prismaAny.auditLog.count({ where }).catch(() => 0),
      prismaAny.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }).catch(() => []),
    ]);
    const actorIds = [...new Set(rows.map((r) => r['actorId'] as string).filter(Boolean))];
    const accounts = actorIds.length
      ? await prismaAny.account.findMany({ where: { id: { in: actorIds } }, select: { id: true, username: true, fullName: true } }).catch(() => [])
      : [];
    const map = new Map(accounts.map((a) => [a.id, a]));
    return {
      total,
      page,
      pageSize,
      items: rows.map((r) => {
        const aid = (r['actorId'] as string | null) ?? null;
        const a = aid ? map.get(aid) : undefined;
        return {
          id: String(r['id']),
          createdAt: (r['createdAt'] as Date)?.toISOString?.() ?? String(r['createdAt'] ?? ''),
          action: String(r['action'] ?? ''),
          entity: (r['entity'] as string | null) ?? null,
          entityId: (r['entityId'] as string | null) ?? null,
          actorId: aid,
          actorUsername: a?.username ?? null,
          actorName: a?.fullName ?? a?.username ?? null,
        };
      }),
      updatedAt: new Date().toISOString(),
    };
  }

  async thresholdConfig() {
    const prismaAny = this.prisma as unknown as {
      materialThreshold: { findMany: (a: unknown) => Promise<Array<Record<string, unknown>>> };
    };
    const rows = await prismaAny.materialThreshold.findMany({ take: 500, orderBy: { updatedAt: 'desc' } }).catch(() => []);
    return {
      observation: resolveObservationWindow(),
      daysPerMonth: 30.4375,
      nearFactor: 1.5,
      floor: 1,
      note: 'Tháng dự phòng là giả định ban đầu, cần kế toán kho/giám đốc xác nhận (hàng nhập nước ngoài có thể cần > 1.5 tháng).',
      overrides: rows,
      updatedAt: new Date().toISOString(),
    };
  }

  async upsertThresholdOverride(materialCode: string, manualThreshold: number | null, actorId: string) {
    const code = String(materialCode ?? '').trim().toUpperCase();
    if (!code) throw Object.assign(new Error('Mã vật tư không hợp lệ'), { status: 400, code: 'INVALID_INPUT' });
    if (manualThreshold !== null && (!Number.isFinite(Number(manualThreshold)) || Number(manualThreshold) < 0)) {
      throw Object.assign(new Error('Ngưỡng nhập tay phải là số >= 0 hoặc null để xóa'), { status: 400, code: 'INVALID_INPUT' });
    }
    const prismaAny = this.prisma as unknown as {
      materialThreshold: { upsert: (a: unknown) => Promise<Record<string, unknown>> };
    };
    const row = await prismaAny.materialThreshold.upsert({
      where: { materialCode: code },
      create: { materialCode: code, manualThreshold, updatedBy: actorId },
      update: { manualThreshold, updatedBy: actorId },
    });
    this.cache.clear();
    return row;
  }
}
