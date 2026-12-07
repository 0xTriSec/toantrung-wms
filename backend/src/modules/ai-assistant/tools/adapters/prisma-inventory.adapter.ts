import { Injectable } from '@nestjs/common';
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
  isRecoveredWarehouse,
  monthsObservedForPeriod,
  type StockSourceMode,
} from '../threshold-rules';
import {
  RECOVERY_CONDITION_UNKNOWN,
  isReusableCondition,
  normalizeRecoveryCondition,
} from '../../../../common/recovery-condition';
import {
  computeWarehouseThresholdRow,
  resolveThreshold,
  toWarehouseThresholdRow,
  type WarehouseThresholdRow,
} from '../../../../common/warehouse-threshold';

/** Chuyển giá trị DB (Decimal | number | null) về số hữu hạn hoặc null. */
function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n =
    value instanceof Prisma.Decimal
      ? value.toNumber()
      : typeof value === 'number'
        ? value
        : Number(value);
  return Number.isFinite(n) ? n : null;
}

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
  /** BA 2026-12-06: bút toán điều chỉnh kiểm kê truy vết qua source_type + source_id. */
  stockTake: { stockTakeNumber: string | null } | null;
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
    // BA 2026-12-06: bút toán điều chỉnh kiểm kê KHÔNG có FK tới
    // stock_take_notes (quyết định BA: không thêm cột). Vì vậy không thể
    // `include` quan hệ — phải nối bằng raw SQL theo source_type + source_id.
    const rows = await (this.prisma as any).$queryRaw`
      SELECT t.id,
        t.transaction_type AS "transactionType",
        t.quantity,
        t.transaction_date AS "transactionDate",
        t.material_code AS "materialCode",
        t.warehouse_id AS "warehouseId",
        t.project_id AS "projectId",
        m.name AS "materialName",
        m.unit,
        w.warehouse_code AS "warehouseCode",
        p.code AS "projectCode",
        r.receipt_number AS "receiptNumber",
        g.issue_number AS "issueNumber",
        mr.return_number AS "returnNumber",
        stn.stock_take_number AS "stockTakeNumber"
      FROM inventory_transactions t
      JOIN materials m ON m.code = t.material_code
      JOIN warehouses w ON w.id = t.warehouse_id
      LEFT JOIN project_sites p ON p.id = t.project_id
      LEFT JOIN goods_receipt_notes r ON r.id = t.receipt_id
      LEFT JOIN goods_issue_notes g ON g.id = t.issue_id
      LEFT JOIN material_returns mr ON mr.id = t.return_id
      LEFT JOIN stock_take_notes stn
        ON t.source_type = 'STOCKTAKE_ADJUSTMENT' AND stn.id = t.source_id
      WHERE (${filters.materialCode ?? null}::text IS NULL OR t.material_code = ${filters.materialCode ?? null})
        AND (${filters.warehouseId ?? null}::text IS NULL OR t.warehouse_id = ${filters.warehouseId ?? null})
        AND (${filters.projectId ?? null}::text IS NULL OR t.project_id = ${filters.projectId ?? null})
        AND (${filters.from ?? null}::text IS NULL OR t.transaction_date >= ${filters.from ? new Date(`${filters.from}T00:00:00+07:00`) : null})
        AND (${filters.to ?? null}::text IS NULL OR t.transaction_date <= ${filters.to ? new Date(`${filters.to}T23:59:59.999+07:00`) : null})
      ORDER BY t.transaction_date ASC, t.id ASC
      LIMIT ${take}
    `;
    return rows.map((row: any) => ({
      id: row.id,
      transactionType: row.transactionType,
      quantity: new Prisma.Decimal(row.quantity),
      transactionDate: row.transactionDate,
      materialCode: row.materialCode,
      warehouseId: row.warehouseId,
      projectId: row.projectId,
      material: { name: row.materialName, unit: row.unit },
      warehouse: { warehouseCode: row.warehouseCode },
      project: { code: row.projectCode },
      receipt: { receiptNumber: row.receiptNumber },
      issue: { issueNumber: row.issueNumber },
      materialReturn: { returnNumber: row.returnNumber },
      stockTake: { stockTakeNumber: row.stockTakeNumber },
    })) as TxRow[];  }

  private docNumber(r: TxRow): string {
    return r.receipt?.receiptNumber ?? r.issue?.issueNumber ?? r.materialReturn?.returnNumber
      ?? r.stockTake?.stockTakeNumber ?? r.id;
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

  async getPeriodSummary(params: PeriodSummaryParams): Promise<PeriodSummaryResult> {
    const to = params.to ?? todayVn();
    const warehouseId = await this.resolveWarehouseId(params.warehouseCode).catch(() => null);
    const rows = await this.baseTransactions({
      materialCode: params.materialCode,
      warehouseId,
      from: params.from,
      to,
    }, 20000);
    const groups = new Map<string, {
      materialCode: string; materialName: string; warehouseCode: string;
      opening: Prisma.Decimal; inbound: Prisma.Decimal; outbound: Prisma.Decimal;
    }>();
    for (const r of rows) {
      const key = JSON.stringify([r.warehouse?.warehouseCode ?? '', r.materialCode]);
      let g = groups.get(key);
      if (!g) {
        g = {
          materialCode: r.materialCode,
          materialName: r.material?.name ?? r.materialCode,
          warehouseCode: r.warehouse?.warehouseCode ?? '',
          opening: new Prisma.Decimal(0),
          inbound: new Prisma.Decimal(0),
          outbound: new Prisma.Decimal(0),
        };
        groups.set(key, g);
      }
      const qty = new Prisma.Decimal(r.quantity);
      const docDate = toVnDate(new Date(r.transactionDate));
      if (params.from && docDate < params.from) {
        g.opening = g.opening.plus(this.isOut(r.transactionType) ? qty.negated() : qty);
      } else if (this.isOut(r.transactionType)) g.outbound = g.outbound.plus(qty);
      else g.inbound = g.inbound.plus(qty);
    }
    return {
      from: params.from ?? null,
      to,
      asOf: to,
      groups: [...groups.values()].slice(0, 100).map((g: { materialCode: string; materialName: string; warehouseCode: string; opening: Prisma.Decimal; inbound: Prisma.Decimal; outbound: Prisma.Decimal }) => ({
        materialCode: g.materialCode,
        materialName: g.materialName,
        warehouseCode: g.warehouseCode,
        opening: g.opening.toFixed(3),
        inbound: g.inbound.toFixed(3),
        outbound: g.outbound.toFixed(3),
        closing: g.opening.plus(g.inbound).minus(g.outbound).toFixed(3),
      })),
    };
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
    const codes = [...new Set(summary.groups.map((g) => g.materialCode))];
    const actualStockSource = params.actualStockSource ?? defaultActualStockSource();
    const [thresholds, warehouseThresholds, materials, warehouses, approvedCounts] = await Promise.all([
      codes.length
        ? (this.prisma as any).materialThreshold.findMany({ where: { materialCode: { in: codes } } }).catch(() => [])
        : [],
      // H3 (câu 40): ngưỡng RIÊNG theo kho (khoá theo warehouseId + materialCode).
      // Không có bảng/cột này ở DB cũ -> `.catch(() => [])` để không vỡ.
      codes.length
        ? (this.prisma as any).warehouseThreshold
            .findMany({
              where: { materialCode: { in: codes } },
              include: { warehouse: { select: { warehouseCode: true } } },
            })
            .catch(() => [])
        : [],
      codes.length
        ? (this.prisma as any).material.findMany({ where: { code: { in: codes } }, select: { code: true, unit: true, category: true } }).catch(() => [])
        : [],
      (this.prisma as any).warehouse.findMany({ select: { id: true, warehouseCode: true, warehouseType: true } }).catch(() => []),
      actualStockSource === 'APPROVED_COUNT' && codes.length
        ? (this.prisma as any).stockTakeDetail
            .findMany({
              where: { materialCode: { in: codes } },
              select: {
                materialCode: true,
                actualQuantity: true,
                countedAt: true,
                stockTake: { select: { stockTakeDate: true, status: true, warehouseId: true } },
              },
              orderBy: { countedAt: 'desc' },
            })
            .catch(() => [])
        : [],
    ]);
    const thMap = new Map((thresholds as any[]).map((t: any) => [t.materialCode ?? t.material_code, t]));
    // H3 (câu 40): ngưỡng riêng theo kho — đã chuẩn hoá về dạng phẳng.
    const whRows: WarehouseThresholdRow[] = (
      warehouseThresholds as any[]
    ).map((t: any) =>
      toWarehouseThresholdRow({
        warehouse: t.warehouse ?? null,
        materialCode: t.materialCode ?? t.material_code ?? '',
        groupCode: t.groupCode ?? t.group_code,
        safetyMonths: t.safetyMonths ?? t.safety_months,
        manualThreshold: t.manualThreshold ?? t.manual_threshold,
      }),
    );
    const unitMap = new Map((materials as any[]).map((m: any) => [m.code, m.unit ?? '']));
    const groupMap = new Map((materials as any[]).map((m: any) => [m.code, m.category ?? '']));
    const typeMap = new Map((warehouses as any[]).map((w: any) => [w.warehouseCode ?? w.warehouse_code, w.warehouseType ?? w.warehouse_type ?? '']));
    // Thuc kiem da duyet gan nhat theo (kho, ma vat tu). Chi lay phieu APPROVED.
    const warehouseCodeById = new Map(
      (warehouses as any[]).map((w: any) => [w.id, w.warehouseCode ?? w.warehouse_code]),
    );
    const countMap = new Map<
      string,
      { qty: number; date: string | null; countedAt: number }
    >();
    for (const c of approvedCounts as any[]) {
      if (String(c.stockTake?.status ?? '').toUpperCase() !== 'APPROVED') continue;
      const countedAtMs = c.countedAt ? new Date(c.countedAt).getTime() : NaN;
      const stockTakeDate = c.stockTake?.stockTakeDate
        ? new Date(c.stockTake.stockTakeDate).toISOString()
        : c.countedAt
          ? new Date(c.countedAt).toISOString()
          : null;
      const whCode = String(warehouseCodeById.get(c.stockTake?.warehouseId) ?? '');
      const key = `${whCode}|${c.materialCode}`;
      // Giu phieu dem MOI NHAT: `orderBy` cua Prisma chi sort trong pham vi
      // moi stockTake, nen phai so sanh ngay dem o cap (kho, ma vat tu).
      const existing = countMap.get(key);
      if (existing && Number.isFinite(countedAtMs) && existing.countedAt >= countedAtMs) {
        continue;
      }
      countMap.set(key, {
        qty: new Prisma.Decimal(c.actualQuantity ?? 0).toNumber(),
        date: stockTakeDate,
        countedAt: Number.isFinite(countedAtMs) ? countedAtMs : -Infinity,
      });
    }
    const items = summary.groups.slice(0, 100).map((g) => {
      const outboundRaw = g.outbound;
      const outbound =
        outboundRaw === null || outboundRaw === undefined
          ? null
          : Number.parseFloat(String(outboundRaw));
      // Ton so khong doc duoc (NaN) phai duoc bao "thieu so lieu", khong duoc
      // quy ve 0 (se tao canh bao "HET HANG" gia).
      const closingRaw = Number.parseFloat(String(g.closing));
      const hasClosing = Number.isFinite(closingRaw);
      const closing = hasClosing ? closingRaw : 0;
      const count = countMap.get(`${g.warehouseCode}|${g.materialCode}`);
      const useCount = actualStockSource === 'APPROVED_COUNT' && count !== undefined;
      const actualStock = useCount ? count!.qty : closing;
      // H3 (câu 40): ngưỡng RIÊNG theo kho được ưu tiên, sau đó mới tới
      // ngưỡng chung theo mã (`material_thresholds` của GĐ4), cuối cùng mới
      // tới công thức BA A–H.
      const materialThreshold = thMap.get(g.materialCode) as any;
      const resolved = resolveThreshold(
        whRows,
        g.warehouseCode,
        g.materialCode,
        materialThreshold
          ? {
              groupCode: materialThreshold.groupCode ?? materialThreshold.group_code,
              safetyMonths: toFiniteNumber(
                materialThreshold.safetyMonths ?? materialThreshold.safety_months,
              ),
              manualThreshold: toFiniteNumber(
                materialThreshold.manualThreshold ?? materialThreshold.manual_threshold,
              ),
            }
          : null,
      );
      const computed = computeWarehouseThresholdRow({
        warehouseCode: g.warehouseCode,
        warehouseType: typeMap.get(g.warehouseCode) ?? null,
        materialGroup: groupMap.get(g.materialCode) ?? null,
        materialCode: g.materialCode,
        monthsObserved,
        closingStock: actualStock,
        outbound,
        hasStockData: useCount || hasClosing,
        threshold: resolved,
      });
      return {
        materialCode: g.materialCode,
        materialName: g.materialName,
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
        // H3: cho FE biết ngưỡng lấy từ đâu (theo kho / theo mã / công thức).
        thresholdSource: computed.thresholdSource,
        configuredGroupCode: computed.configuredGroupCode,
        configuredSafetyMonths: computed.configuredSafetyMonths,
      };
    });
    return { from: summary.from, to, asOf: to, monthsObserved: String(Number(monthsObserved.toFixed(2))), items };
  }

  async listReusableRecovered(params: ReusableRecoveredParams): Promise<ReusableRecoveredResult> {
    const limit = Math.min(100, Math.max(1, params.limit ?? 50));
    const where: any = { closingStock: { gt: 0 } };
    if (params.materialCode) where.materialCode = params.materialCode;
    if (params.warehouseCode) {
      const w = await (this.prisma as any).warehouse.findFirst({
        where: { OR: [{ id: params.warehouseCode }, { warehouseCode: params.warehouseCode }] },
        select: { id: true },
      }).catch(() => null);
      if (w) where.warehouseId = w.id;
    }
    const rows = await (this.prisma as any).inventory.findMany({
      where,
      take: limit * 2,
      include: {
        material: { select: { code: true, name: true } },
        warehouse: { select: { warehouseCode: true, warehouseType: true } },
      },
      orderBy: { closingStock: 'desc' },
    }).catch(() => []);
    const filtered = (rows as any[]).filter((r: any) =>
      isRecoveredWarehouse(r.warehouse?.warehouseType),
    );
    // K11: chi tra ve kho thu hoi that (warehouse_type RETURNS -> RECOVERED).
    // Khong fallback ve kho thuong khi khong co dong thu hoi.
    const useRows = filtered.slice(0, limit);
    const details = useRows.length
      ? await (this.prisma as any).materialReturnDetail.findMany({
        where: { materialCode: { in: [...new Set(useRows.map((r: any) => r.materialCode))] } },
        select: { materialCode: true, materialCondition: true, note: true },
        take: limit * 3,
      }).catch(() => [])
      : [];
    const condMap = new Map<string, any>();
    for (const d of details as any[]) {
      // H4 (BA 2026-12-06, câu 13): CHUẨN DUY NHẤT là `usable|repair|discard`
      // (DTO `recovery.dto.ts` + `recovery.service.ts` ghi DB đúng 3 giá trị này).
      // BUG CŨ: adapter lọc `TOT|TAI_SU_DUNG|GOOD` -> KHÔNG mã nào khớp ->
      // `listReusableRecovered` luôn trả `condition = 'CHUA_QC'`.
      // Chỉ `usable` là đủ điều kiện tái sử dụng (repair/discard thì không).
      if (isReusableCondition(d.materialCondition ?? d.material_condition))
        condMap.set(d.materialCode ?? d.material_code, d);
    }
    return {
      total: useRows.length,
      asOf: todayVn(),
      items: useRows.map((r: any) => {
        const d = condMap.get(r.materialCode);
        return {
          materialCode: r.materialCode,
          materialName: r.material?.name ?? r.materialCode,
          warehouseCode: r.warehouse?.warehouseCode ?? '',
          quantity: new Prisma.Decimal(r.closingStock ?? 0).toFixed(3),
          condition: d
            ? (normalizeRecoveryCondition(d.materialCondition ?? d.material_condition) ??
              RECOVERY_CONDITION_UNKNOWN)
            : RECOVERY_CONDITION_UNKNOWN,
          note: d ? String(d.note ?? '') : '',
        };
      }),
    };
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
