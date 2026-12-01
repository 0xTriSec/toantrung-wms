import { Injectable } from '@nestjs/common';
import { InventoryQueryService } from '../../../inventory-journal/inventory-query.service';
import { InventoryQueryDto } from '../../../inventory-journal/inventory-query.dto';
import { parseInventoryReadPolicy, PrismaInventoryQuerySource } from '../../../inventory-journal/prisma-inventory-query.source';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../common/prisma.service';
import type {
  AiInventoryPort,
  AuditSearchParams,
  AuditSearchResult,
  IssuedByProjectParams,
  IssuedByProjectResult,
  LowStockAlertParams,
  LowStockAlertResult,
  PeriodSummaryParams,
  PeriodSummaryResult,
  RecentTransactionsParams,
  RecentTransactionsResult,
  ReusableRecoveredParams,
  ReusableRecoveredResult,
  StockBalanceParams,
  StockBalanceResult,
  StockCardParams,
  StockCardResult,
  StocktakeDiffParams,
  StocktakeDiffResult,
} from '../data-ports';
import {
  DEFAULT_MONTHS_OBSERVED,
  computeThresholdRowExact as computeThresholdRow,
  monthsObservedForPeriod,
  type StockSourceMode,
} from '../threshold-rules';

type TxRow = {
  id: string;
  transactionType: string;
  quantity: Prisma.Decimal;
  transactionDate: Date;
  materialCode: string;
  warehouseId: string;
  projectId: string | null;
  material: { name: string; unit: string } | null;
  warehouse: { warehouseCode: string } | null;
  project: { code: string } | null;
  receipt: { receiptNumber: string | null } | null;
  issue: { issueNumber: string | null } | null;
  materialReturn: { returnNumber: string | null } | null;
};

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

function todayVn(): string {
  return toVnDate(new Date());
}

/**
 * Nguon ton thuc te mac dinh cho canh bao nguong BA.
 *
 * - `LEDGER` (mac dinh): ton cuoi so.
 * - `APPROVED_COUNT`: thuc kiem da duyet gan nhat (neu co), kem ngay thuc kiem.
 *
 * Chua co quyet dinh cua BA ve nguon mac dinh -> mac dinh TON SO va giu
 * tham so thuc kiem de bai doi chieu van dung duoc.
 */
export function defaultActualStockSource(): StockSourceMode {
  const raw = String(process.env.AI_THRESHOLD_ACTUAL_STOCK_SOURCE ?? '').trim().toUpperCase();
  return raw === 'APPROVED_COUNT' ? 'APPROVED_COUNT' : 'LEDGER';
}

/** Adapter that doc truc tiep bang posted (inventory_transactions + inventories). */
@Injectable()
export class PrismaInventoryAdapter implements AiInventoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveWarehouseId(warehouseCode?: string): Promise<string | null> {
    if (!warehouseCode) return null;
    const w = await (this.prisma as any).warehouse.findFirst({
      where: { OR: [{ id: warehouseCode }, { warehouseCode }] },
      select: { id: true },
    });
    if (!w) throw Object.assign(new Error(`Không tìm thấy kho ${warehouseCode}`), { status: 404, code: 'WAREHOUSE_NOT_FOUND' });
    return w.id as string;
  }

  private async resolveProjectId(projectCode?: string): Promise<string | null> {
    if (!projectCode) return null;
    const p = await (this.prisma as any).projectSite.findFirst({
      where: { OR: [{ id: projectCode }, { code: projectCode }] },
      select: { id: true },
    });
    if (!p) throw Object.assign(new Error(`Không tìm thấy công trình ${projectCode}`), { status: 404, code: 'PROJECT_NOT_FOUND' });
    return p.id as string;
  }

  async getStockBalance(params: StockBalanceParams): Promise<StockBalanceResult | null> {
    const code = (params.materialCode ?? '').trim();
    if (!code) return null;
    const material = await (this.prisma as any).material.findFirst({
      where: { code, isActive: true },
      select: { code: true, name: true, unit: true },
    });
    if (!material) return null;
    const warehouseId = await this.resolveWarehouseId(params.warehouseCode).catch(() => null);
    // Lot: batchCode hoac batchKey; neu khong thay thi tra null de bao no_evidence.
    let batchIds: string[] | null = null;
    let batchKey: string | null = null;
    if (params.lotCode) {
      const batches = await (this.prisma as any).batch.findMany({
        where: { materialCode: code, batchCode: params.lotCode },
        select: { id: true },
      });
      if (!batches.length) {
        batchKey = params.lotCode;
      } else {
        batchIds = batches.map((b: any) => b.id as string);
      }
    }
    const where: any = { materialCode: code };
    if (warehouseId) where.warehouseId = warehouseId;
    if (batchIds) where.batchId = { in: batchIds };
    else if (batchKey) where.batchKey = batchKey;
    else if (params.lotCode) {
      // Khong co batchCode khop: thu batchKey trung lotCode.
      where.batchKey = params.lotCode;
    }
    const rows = await (this.prisma as any).inventory.findMany({
      where,
      select: { closingStock: true, warehouseId: true, batchId: true, materialCode: true },
      take: 100,
    });
    if (!rows.length) return null;
    let total = new Prisma.Decimal(0);
    for (const r of rows) total = total.plus(new Prisma.Decimal(r.closingStock ?? 0));
    let warehouseCode: string | null = params.warehouseCode ?? null;
    if (rows.length === 1 && !warehouseCode) {
      const w = await (this.prisma as any).warehouse.findFirst({
        where: { id: rows[0].warehouseId }, select: { warehouseCode: true },
      });
      warehouseCode = w?.warehouseCode ?? null;
    } else if (rows.length > 1) {
      warehouseCode = params.warehouseCode ?? null;
    }
    return {
      materialCode: material.code,
      materialName: material.name,
      unit: material.unit,
      warehouseCode,
      lotCode: params.lotCode ?? null,
      closing: total.toFixed(3),
      asOf: params.asOf ?? todayVn(),
    };
  }

  private async baseTransactions(filters: {
    materialCode?: string; warehouseId?: string | null; projectId?: string | null;
    from?: string; to?: string;
  }, take = 5000): Promise<TxRow[]> {
    const where: any = {};
    if (filters.materialCode) where.materialCode = filters.materialCode;
    if (filters.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.from || filters.to) {
      where.transactionDate = {};
      if (filters.from) where.transactionDate.gte = new Date(`${filters.from}T00:00:00+07:00`);
      if (filters.to) where.transactionDate.lte = new Date(`${filters.to}T23:59:59.999+07:00`);
    }
    return (this.prisma as any).inventoryTransaction.findMany({
      where,
      orderBy: [{ transactionDate: 'asc' }, { id: 'asc' }],
      take,
      include: {
        material: { select: { name: true, unit: true } },
        warehouse: { select: { warehouseCode: true } },
        project: { select: { code: true } },
        receipt: { select: { receiptNumber: true } },
        issue: { select: { issueNumber: true } },
        materialReturn: { select: { returnNumber: true } },
      },
    });
  }

  private docNumber(r: TxRow): string {
    return r.receipt?.receiptNumber ?? r.issue?.issueNumber ?? r.materialReturn?.returnNumber ?? r.id;
  }

  private isOut(t: string): boolean {
    return t === 'OUT';
  }

  async getStockCard(params: StockCardParams): Promise<StockCardResult> {
    const code = (params.materialCode ?? '').trim();
    const to = params.to ?? todayVn();
    const warehouseId = await this.resolveWarehouseId(params.warehouseCode).catch(() => null);
    const rows = await this.baseTransactions({ materialCode: code, warehouseId, to });
    let opening = new Prisma.Decimal(0);
    let inbound = new Prisma.Decimal(0);
    let outbound = new Prisma.Decimal(0);
    let balance = new Prisma.Decimal(0);
    const out: StockCardResult['rows'] = [];
    for (const r of rows) {
      const qty = new Prisma.Decimal(r.quantity);
      const delta = this.isOut(r.transactionType) ? qty.negated() : qty;
      balance = balance.plus(delta);
      const docDate = toVnDate(new Date(r.transactionDate));
      if (params.from && docDate < params.from) {
        opening = balance;
        continue;
      }
      if (this.isOut(r.transactionType)) outbound = outbound.plus(qty);
      else inbound = inbound.plus(qty);
      out.push({
        documentDate: docDate,
        documentNumber: this.docNumber(r),
        operationType: r.transactionType,
        direction: this.isOut(r.transactionType) ? 'OUT' : 'IN',
        quantity: qty.toFixed(3),
        balance: balance.toFixed(3),
        warehouseCode: r.warehouse?.warehouseCode ?? '',
      });
    }
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const start = (page - 1) * pageSize;
    return {
      materialCode: code,
      opening: opening.toFixed(3),
      inbound: inbound.toFixed(3),
      outbound: outbound.toFixed(3),
      closing: balance.toFixed(3),
      asOf: to,
      from: params.from ?? null,
      to,
      rows: out.slice(start, start + pageSize),
    };
  }

  async getIssuedByProject(params: IssuedByProjectParams): Promise<IssuedByProjectResult> {
    const projectId = await this.resolveProjectId(params.projectCode);
    const rows = await this.baseTransactions({
      projectId,
      materialCode: params.materialCode,
      from: params.from,
      to: params.to,
    });
    const outs = rows.filter((r) => this.isOut(r.transactionType));
    const pageSize = Math.min(100, params.pageSize ?? 20);
    const page = Math.max(1, params.page ?? 1);
    const items = outs.map((r) => ({
      documentDate: toVnDate(new Date(r.transactionDate)),
      documentNumber: this.docNumber(r),
      materialCode: r.materialCode,
      materialName: r.material?.name ?? r.materialCode,
      quantity: new Prisma.Decimal(r.quantity).toFixed(3),
      warehouseCode: r.warehouse?.warehouseCode ?? '',
    }));
    const start = (page - 1) * pageSize;
    return { projectCode: params.projectCode, total: items.length, items: items.slice(start, start + pageSize), asOf: params.to ?? todayVn() };
  }

  async listRecentTransactions(params: RecentTransactionsParams): Promise<RecentTransactionsResult> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    const warehouseId = await this.resolveWarehouseId(params.warehouseCode).catch(() => null);
    const projectId = params.projectCode ? await this.resolveProjectId(params.projectCode).catch(() => null) : null;
    const where: any = {};
    if (params.materialCode) where.materialCode = params.materialCode;
    if (warehouseId) where.warehouseId = warehouseId;
    if (projectId) where.projectId = projectId;
    const rows = await (this.prisma as any).inventoryTransaction.findMany({
      where,
      orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
      take: limit,
      include: {
        material: { select: { name: true } },
        warehouse: { select: { warehouseCode: true } },
        project: { select: { code: true } },
        receipt: { select: { receiptNumber: true } },
        issue: { select: { issueNumber: true } },
        materialReturn: { select: { returnNumber: true } },
      },
    });
    return {
      total: rows.length,
      asOf: todayVn(),
      items: rows.map((r: TxRow) => ({
        documentDate: toVnDate(new Date(r.transactionDate)),
        documentNumber: this.docNumber(r),
        operationType: r.transactionType,
        direction: this.isOut(r.transactionType) ? 'OUT' : 'IN',
        materialCode: r.materialCode,
        materialName: r.material?.name ?? r.materialCode,
        quantity: new Prisma.Decimal(r.quantity).toFixed(3),
        warehouseCode: r.warehouse?.warehouseCode ?? '',
        projectCode: r.project?.code ?? null,
      })),
    };
  }

  async listStocktakeDifferences(params: StocktakeDiffParams): Promise<StocktakeDiffResult> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    // G4: loại đợt đã xóa (CANCELLED) khỏi mọi thống kê mặc định.
    const where: any = {
      discrepancyQuantity: { not: 0 },
      stockTake: { status: { not: 'CANCELLED' } },
    };
    if (params.materialCode) where.materialCode = params.materialCode;
    if (params.warehouseCode) {
      const w = await (this.prisma as any).warehouse.findFirst({
        where: { OR: [{ id: params.warehouseCode }, { warehouseCode: params.warehouseCode }] },
        select: { id: true },
      });
      if (!w) return { total: 0, items: [] };
      where.stockTake = { ...(where.stockTake ?? {}), warehouseId: w.id };
    }
    const rows = await (this.prisma as any).stockTakeDetail.findMany({
      where,
      take: limit,
      include: {
        stockTake: { select: { stockTakeNumber: true, status: true, warehouse: { select: { warehouseCode: true } } } },
      },
      orderBy: { id: 'asc' },
    });
    return {
      total: rows.length,
      items: rows.map((r: any) => ({
        stockTakeNumber: r.stockTake?.stockTakeNumber ?? '',
        warehouseCode: r.stockTake?.warehouse?.warehouseCode ?? params.warehouseCode ?? '',
        materialCode: r.materialCode,
        systemQuantity: new Prisma.Decimal(r.systemQuantity ?? 0).toFixed(3),
        actualQuantity: new Prisma.Decimal(r.actualQuantity ?? 0).toFixed(3),
        discrepancyQuantity: new Prisma.Decimal(r.discrepancyQuantity ?? 0).toFixed(3),
        status: r.stockTake?.status ?? '',
      })),
    };
  }

  private querySource() {
    return new PrismaInventoryQuerySource(this.prisma,
      parseInventoryReadPolicy(process.env.INVENTORY_QUERY_POLICY));
  }

  async getPeriodSummary(params: PeriodSummaryParams): Promise<PeriodSummaryResult> {
    const report = await new InventoryQueryService(this.querySource()).reportRows(
      Object.assign(new InventoryQueryDto(), params),
    );
    return { from: report.from, to: report.to, asOf: report.asOf, groups: report.items };
  }

  async getLowStockAlerts(params: LowStockAlertParams): Promise<LowStockAlertResult> {
    const to = params.to ?? todayVn();
    const summary = await this.getPeriodSummary({
      from: params.from,
      to,
      warehouseCode: params.warehouseCode,
      materialCode: params.materialCode,
    });
    let monthsObserved = DEFAULT_MONTHS_OBSERVED;
    if (summary.from && summary.to) {
      monthsObserved = monthsObservedForPeriod(summary.from, summary.to);
    }
    const Quantity = Prisma.Decimal.clone({ precision: 65 });
    const aggregates = new Map<string, PeriodSummaryResult['groups'][number]>();
    for (const row of summary.groups) {
      const key = JSON.stringify([row.warehouseCode, row.materialCode]);
      const previous = aggregates.get(key);
      if (!previous) aggregates.set(key, { ...row });
      else for (const field of ['opening', 'inbound', 'outbound', 'closing'] as const) {
        previous[field] = new Quantity(previous[field]).plus(row[field]).toFixed();
      }
    }
    const groups = [...aggregates.values()];
    const codes = [...new Set(groups.map((g) => g.materialCode))];
    const actualStockSource = params.actualStockSource ?? defaultActualStockSource();
    const [thresholds, materials, warehouses, approvedCounts] = await Promise.all([
      codes.length
        ? (this.prisma as any).materialThreshold.findMany({ where: { materialCode: { in: codes } } })
        : [],
      codes.length
        ? (this.prisma as any).material.findMany({ where: { code: { in: codes } }, select: { code: true, unit: true, category: true } })
        : [],
      (this.prisma as any).warehouse.findMany({ select: { id: true, warehouseCode: true, warehouseType: true } }),
      actualStockSource === 'APPROVED_COUNT' && codes.length
        ? (this.prisma as any).stockTakeDetail
            .findMany({
              where: { materialCode: { in: codes }, stockTake: { status: 'APPROVED', stockTakeDate: { lte: new Date(`${to}T23:59:59.999+07:00`) } } },
              select: {
                materialCode: true,
                stockTakeId: true,
                actualQuantity: true,
                stockTake: { select: { id: true, stockTakeDate: true, approvedAt: true, status: true, warehouseId: true } },
              },
              orderBy: [{ stockTake: { stockTakeDate: 'desc' } }, { stockTake: { approvedAt: 'desc' } }],
            })

        : [],
    ]);
    const thMap = new Map((thresholds as any[]).map((t: any) => [t.materialCode ?? t.material_code, t]));
    const unitMap = new Map((materials as any[]).map((m: any) => [m.code, m.unit ?? '']));
    const groupMap = new Map((materials as any[]).map((m: any) => [m.code, m.category ?? '']));
    const typeMap = new Map((warehouses as any[]).map((w: any) => [w.warehouseCode ?? w.warehouse_code, w.warehouseType ?? w.warehouse_type ?? '']));
    // Thuc kiem da duyet gan nhat theo (kho, ma vat tu). Chi lay phieu APPROVED.
    const warehouseCodeById = new Map(
      (warehouses as any[]).map((w: any) => [w.id, w.warehouseCode ?? w.warehouse_code]),
    );
    type ApprovedSession = {
      stockTakeId: string; warehouseCode: string; materialCode: string;
      qty: InstanceType<typeof Quantity>; date: string; day: number;
      approvedAt: number; ambiguous: boolean;
    };
    // A session is a StockTakeNote, not an individual detail's countedAt.
    const sessions = new Map<string, ApprovedSession>();
    for (const detail of approvedCounts as any[]) {
      const note = detail.stockTake;
      if (note?.status !== 'APPROVED' || !note.stockTakeDate) continue;
      const stockTakeId = note.id ?? detail.stockTakeId;
      const day = new Date(note.stockTakeDate).getTime();
      if (!stockTakeId || !Number.isFinite(day)) continue;
      // stockTakeDate is SQL DATE; compare its calendar value, not countedAt.
      const date = new Date(day).toISOString();
      if (date.slice(0, 10) > to) continue;
      const warehouseCode = warehouseCodeById.get(note.warehouseId);
      if (!warehouseCode) continue;
      const key = JSON.stringify([note.warehouseId, detail.materialCode, stockTakeId]);
      const session = sessions.get(key);
      if (session) {
        session.qty = session.qty.plus(detail.actualQuantity);
      } else {
        const approval = note.approvedAt ? new Date(note.approvedAt).getTime() : NaN;
        sessions.set(key, { stockTakeId, warehouseCode, materialCode: detail.materialCode,
          qty: new Quantity(detail.actualQuantity), date, day,
          approvedAt: Number.isFinite(approval) ? approval : -Infinity, ambiguous: false });
      }
    }
    const countMap = new Map<string, ApprovedSession>();
    for (const session of sessions.values()) {
      const key = JSON.stringify([session.warehouseCode, session.materialCode]);
      const previous = countMap.get(key);
      if (!previous || session.day > previous.day ||
          (session.day === previous.day && session.approvedAt > previous.approvedAt)) {
        countMap.set(key, session);
      } else if (session.day === previous.day && session.approvedAt === previous.approvedAt &&
          session.stockTakeId !== previous.stockTakeId) {
        // Without a unique latest session, keep the configured ledger fallback.
        previous.ambiguous = true;
      }
    }
    const items = groups.map((g) => {
      const outboundRaw = g.outbound;
      const outbound =
        outboundRaw === null || outboundRaw === undefined
          ? null
          : new Quantity(outboundRaw);
      // Ton so khong doc duoc (NaN) phai duoc bao "thieu so lieu", khong duoc
      // quy ve 0 (se tao canh bao "HET HANG" gia).
      const closingRaw = new Quantity(g.closing);
      const hasClosing = closingRaw.isFinite();
      const closing = hasClosing ? closingRaw : new Quantity(0);
      const count = countMap.get(JSON.stringify([g.warehouseCode, g.materialCode]));
      const useCount = actualStockSource === 'APPROVED_COUNT' && count !== undefined && !count.ambiguous;
      const actualStock = useCount ? count!.qty.toFixed() : closing;
      const th = thMap.get(g.materialCode) as any;
      const manualRaw = th?.manualThreshold ?? th?.manual_threshold;
      const manual = manualRaw === null || manualRaw === undefined ? null : new Quantity(manualRaw);
      const computed = computeThresholdRow({
        stockType: g.stockType,
        warehouseCode: g.warehouseCode,
        warehouseType: typeMap.get(g.warehouseCode) ?? null,
        materialGroup: groupMap.get(g.materialCode) ?? null,
        materialCode: g.materialCode,
        monthsObserved,
        manualThreshold: manual,
        closingStock: actualStock,
        outbound,
        hasStockData: useCount || hasClosing,
      });
      return {
        materialCode: g.materialCode,
        materialName: g.materialName,
        stockType: g.stockType,
        warehouseCode: g.warehouseCode,
        unit: unitMap.get(g.materialCode) ?? '',
        closing: useCount ? String(actualStock) : g.closing,
        avgOutboundPerMonth:
          computed.avgOutboundPerMonth === null
            ? ''
            : computed.avgOutboundPerMonth.toFixed(3),
        groupCode: computed.groupCode,
        safetyMonths: String(computed.safetyMonths ?? ''),
        threshold: String(computed.appliedThreshold ?? ''),
        shortage: String(computed.shortage ?? ''),
        status: computed.status,
        actualCountDate: useCount ? count!.date : null,
      };
    });
    return { from: summary.from, to, asOf: summary.asOf, monthsObserved: String(Number(monthsObserved.toFixed(2))), items };
  }

  async listReusableRecovered(params: ReusableRecoveredParams): Promise<ReusableRecoveredResult> {
    const snapshot = await this.querySource().read({
      stockType: 'RECOVERED', materialCode: params.materialCode,
      warehouseCode: params.warehouseCode,
    }, todayVn());
    const Quantity = Prisma.Decimal.clone({ precision: 65 });
    const lots = new Map<string, {
      row: typeof snapshot.movements[number]; balance: InstanceType<typeof Quantity>;
      eligible: boolean; projectCode: string | null; hasIncoming: boolean;
    }>();
    const reusable = new Set(['TOT', 'TAI_SU_DUNG']);
    for (const row of snapshot.movements) {
      const key = JSON.stringify([row.warehouseCode, row.materialCode, row.lotId ?? row.lotCode]);
      let lot = lots.get(key);
      if (!lot) {
        lot = { row, balance: new Quantity(0), eligible: true, projectCode: row.projectCode, hasIncoming: false };
        lots.set(key, lot);
      }
      const quantity = new Quantity(row.quantity);
      lot.balance = lot.balance.plus(row.direction === 'IN' ? quantity : quantity.negated());
      if (row.direction === 'IN') {
        const origin = row.recoveryProjectCode === undefined ? row.projectCode : row.recoveryProjectCode;
        // No QC inference from another return, material code or different lot.
        // Mixed origins/conditions and unidentifiable lots require source-owner review.
        if (!row.lotId?.trim() || !row.lotCode?.trim() || !row.warehouseCode.trim() || row.sourceType !== 'RETURN' ||
            !reusable.has(row.recoveryCondition ?? '') || !origin?.trim() ||
            (lot.hasIncoming && origin !== lot.projectCode)) lot.eligible = false;
        lot.row = row; lot.projectCode = origin; lot.hasIncoming = true;
      }
    }
    const items = [...lots.values()]
      .filter((lot) => lot.eligible && lot.balance.isPositive() && !lot.balance.isZero())
      .sort((a, b) => b.balance.comparedTo(a.balance) || a.row.id.localeCompare(b.row.id))
      .map(({ row, balance, projectCode }) => ({
        materialCode: row.materialCode, materialName: row.materialName,
        warehouseCode: row.warehouseCode, quantity: balance.toFixed(),
        lotId: row.lotId, lotCode: row.lotCode, projectCode,
        condition: row.recoveryCondition!, note: row.description ?? '',
      }));
    return { total: items.length, asOf: snapshot.asOf,
      items: params.limit === undefined ? items : items.slice(0, Math.min(100, Math.max(1, params.limit))) };
  }

  async searchAudit(params: AuditSearchParams): Promise<AuditSearchResult> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    const where: any = {};
    if (params.action) where.action = params.action;
    if (params.entity) where.entity = params.entity;
    if (params.entityId) where.entityId = params.entityId;
    let rows: any[] = [];
    try {
      rows = await (this.prisma as any).auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit });
    } catch {
      rows = [];
    }
    return {
      total: rows.length,
      asOf: todayVn(),
      items: rows.map((r: any) => ({
        id: String(r.id),
        actorId: r.actorId ?? r.actor_id ?? null,
        action: String(r.action),
        entity: r.entity ?? null,
        entityId: r.entityId ?? r.entity_id ?? null,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt ?? ''),
      })),
    };
  }
}
