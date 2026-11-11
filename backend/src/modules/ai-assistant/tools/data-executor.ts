import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma.service';
import { AI_TOOL_PERMISSIONS, canUseTool } from '../policy/permission-gate';
import type { AiInventoryPort } from './data-ports';
import { PrismaInventoryAdapter } from './adapters/prisma-inventory.adapter';
import { MockInventoryAdapter } from './adapters/mock-inventory.adapter';
import type { DataToolName, PlannedTool } from './tool-planner';

export interface ExecutedTool {
  tool: DataToolName;
  args: Record<string, string | number>;
  ok: boolean;
  denied?: boolean;
  missingPermission?: string[];
  errorCode?: string;
  /** Khoi du lieu danh dau de dua vao LLM. */
  block?: string;
  /** Bang so lieu dung de hien thi (khong lay tu van ban AI). */
  table?: { columns: string[]; rows: string[][]; title: string };
  raw?: unknown;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

/** Thuc thi tool du lieu: kiem tra quyen truoc, goi adapter, dung bang tu du lieu that. */
@Injectable()
export class AiToolExecutor {
  private readonly port: AiInventoryPort;

  constructor(private readonly prisma: PrismaService) {
    // GĐ2: doc truc tiep tu DB da co san; khi chua co du lieu van tra rong,
    // orchestrator se bao no_evidence chu khong bia so.
    try {
      this.port = new PrismaInventoryAdapter(prisma);
    } catch {
      this.port = new MockInventoryAdapter();
    }
  }

  async execute(
    plans: PlannedTool[],
    userPermissions: string[],
  ): Promise<{ executed: ExecutedTool[]; toolsUsed: string[]; denied?: ExecutedTool }> {
    const executed: ExecutedTool[] = [];
    const toolsUsed: string[] = [];
    for (const p of plans.slice(0, 3)) {
      if (!canUseTool(p.tool, userPermissions)) {
        const need = AI_TOOL_PERMISSIONS[p.tool] ?? [];
        const denied: ExecutedTool = {
          tool: p.tool, args: p.args, ok: false, denied: true, missingPermission: need,
        };
        executed.push(denied);
        return { executed, toolsUsed, denied };
      }
      toolsUsed.push(p.tool);
      try {
        const res = await this.callTool(p);
        executed.push(res);
      } catch (e: any) {
        executed.push({
          tool: p.tool, args: p.args, ok: false,
          errorCode: e?.code ?? 'TOOL_ERROR',
          block: `[TOOL ${p.tool} loi: ${e?.message ?? 'khong doc duoc du lieu'}]`,
        });
      }
    }
    return { executed, toolsUsed };
  }

  private async callTool(p: PlannedTool): Promise<ExecutedTool> {
    const a = p.args as any;
    switch (p.tool) {
      case 'get_stock_balance': {
        const r = await this.port.getStockBalance({
          materialCode: String(a.materialCode ?? ''),
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          lotCode: a.lotCode ? String(a.lotCode) : undefined,
          asOf: a.asOf ? String(a.asOf) : undefined,
        });
        if (!r) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_stock_balance] khong co so lieu cho ma ${fmt(a.materialCode)}` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_stock_balance | tham so: ma=${r.materialCode}, kho=${r.warehouseCode ?? 'tong'}, lo=${r.lotCode ?? 'tong'} | thoi diem: ${r.asOf}]\nTon: ${r.closing} ${r.materialName ? `(${r.materialName}, don vi ${r.unit})` : ''}`,
          table: { title: `Ton kho ${r.materialCode}`, columns: ['Ma', 'Ten', 'Kho', 'Ton', 'Don vi'], rows: [[r.materialCode, r.materialName, r.warehouseCode ?? 'Tong', r.closing, r.unit]] },
        };
      }
      case 'get_stock_card': {
        const r = await this.port.getStockCard({
          materialCode: String(a.materialCode ?? ''),
          from: a.from ? String(a.from) : undefined,
          to: a.to ? String(a.to) : undefined,
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          lotCode: a.lotCode ? String(a.lotCode) : undefined,
          page: typeof a.page === 'number' ? a.page : 1,
          pageSize: typeof a.pageSize === 'number' ? a.pageSize : 20,
        });
        if (!r.rows.length && r.opening === '0' && r.inbound === '0' && r.outbound === '0') {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_stock_card] khong co bien dong cho ma ${fmt(a.materialCode)}` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_stock_card | ma=${r.materialCode} | ky: ${r.from ?? 'dau'}..${r.to} | ton dau=${r.opening} | nhap=${r.inbound} | xuat=${r.outbound} | ton cuoi=${r.closing} | asOf=${r.asOf}]\n${r.rows.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.direction} ${x.quantity} (ton ${x.balance})`).join('\n')}`,
          table: {
            title: `The kho ${r.materialCode}`,
            columns: ['Ngay', 'Chung tu', 'Loai', 'So luong', 'Ton sau'],
            rows: r.rows.slice(0, 20).map((x) => [x.documentDate, x.documentNumber, x.operationType, x.quantity, x.balance]),
          },
        };
      }
      case 'get_issued_by_project': {
        const r = await this.port.getIssuedByProject({
          projectCode: String(a.projectCode ?? ''),
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
          from: a.from ? String(a.from) : undefined,
          to: a.to ? String(a.to) : undefined,
          page: 1, pageSize: typeof a.pageSize === 'number' ? a.pageSize : 20,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_issued_by_project] cong trinh ${fmt(a.projectCode)} chua co xuat kho` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_issued_by_project | cong trinh=${r.projectCode} | tong dong=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.materialCode} ${x.quantity}`).join('\n')}`,
          table: {
            title: `Xuat cho ${r.projectCode}`,
            columns: ['Ngay', 'Chung tu', 'Ma VT', 'Ten', 'So luong', 'Kho'],
            rows: r.items.slice(0, 20).map((x) => [x.documentDate, x.documentNumber, x.materialCode, x.materialName, x.quantity, x.warehouseCode]),
          },
        };
      }
      case 'list_recent_transactions': {
        const r = await this.port.listRecentTransactions({
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          projectCode: a.projectCode ? String(a.projectCode) : undefined,
          limit: typeof a.limit === 'number' ? a.limit : 20,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL list_recent_transactions] khong co giao dich phu hop' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL list_recent_transactions | tong=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.operationType} ${x.direction} ${x.materialCode} ${x.quantity}`).join('\n')}`,
          table: {
            title: 'Nhat ky giao dich',
            columns: ['Ngay', 'Chung tu', 'Ma VT', 'Loai', 'So luong'],
            rows: r.items.slice(0, 20).map((x) => [x.documentDate, x.documentNumber, x.materialCode, x.operationType, x.quantity]),
          },
        };
      }
      case 'list_stocktake_differences': {
        const r = await this.port.listStocktakeDifferences({
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          limit: typeof a.limit === 'number' ? a.limit : 20,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL list_stocktake_differences] khong co chenh lech' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL list_stocktake_differences | tong=${r.total}]\n${r.items.slice(0, 10).map((x) => `${x.stockTakeNumber} ${x.materialCode} he thong ${x.systemQuantity} thuc te ${x.actualQuantity} chenh ${x.discrepancyQuantity}`).join('\n')}`,
          table: {
            title: 'Chenh lech kiem ke',
            columns: ['Phieu', 'Kho', 'Ma VT', 'He thong', 'Thuc te', 'Chenh'],
            rows: r.items.slice(0, 20).map((x) => [x.stockTakeNumber, x.warehouseCode, x.materialCode, x.systemQuantity, x.actualQuantity, x.discrepancyQuantity]),
          },
        };
      }
      case 'get_period_summary': {
        const r = await this.port.getPeriodSummary({
          from: a.from ? String(a.from) : undefined,
          to: a.to ? String(a.to) : undefined,
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
        });
        if (!r.groups.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL get_period_summary] khong co so lieu ky nay' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_period_summary | ky: ${r.from ?? 'dau'}..${r.to} | asOf=${r.asOf}]\n${r.groups.slice(0, 10).map((g) => `${g.warehouseCode} ${g.materialCode} dau ${g.opening} nhap ${g.inbound} xuat ${g.outbound} cuoi ${g.closing}`).join('\n')}`,
          table: {
            title: `Nhap xuat ton ${r.from ?? ''}..${r.to}`,
            columns: ['Kho', 'Ma VT', 'Ton dau', 'Nhap', 'Xuat', 'Ton cuoi'],
            rows: r.groups.slice(0, 20).map((g) => [g.warehouseCode, g.materialCode, g.opening, g.inbound, g.outbound, g.closing]),
          },
        };
      }
      default:
        return { tool: p.tool, args: p.args, ok: false, errorCode: 'UNKNOWN_TOOL' };
    }
  }
}
