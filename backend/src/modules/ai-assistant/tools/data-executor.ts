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
  /** Khối dữ liệu đánh dấu để đưa vào LLM. */
  block?: string;
  /** Bảng số liệu dùng để hiển thị (không lấy từ văn bản AI). */
  table?: { columns: string[]; rows: string[][]; title: string };
  raw?: unknown;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

/** Thực thi tool dữ liệu: kiểm tra quyền trước, gọi adapter, dựng bảng từ dữ liệu thật. */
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
          block: `[TOOL ${p.tool} lỗi: ${e?.message ?? 'không đọc được dữ liệu'}]`,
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_stock_balance] không có số liệu cho mã ${fmt(a.materialCode)}` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_stock_balance | tham số: mã=${r.materialCode}, kho=${r.warehouseCode ?? 'tổng'}, lô=${r.lotCode ?? 'tổng'} | thời điểm: ${r.asOf}]\nTồn: ${r.closing} ${r.materialName ? `(${r.materialName}, đơn vị ${r.unit})` : ''}`,
          table: { title: `Tồn kho ${r.materialCode}`, columns: ['Mã', 'Tên', 'Kho', 'Tồn', 'Đơn vị'], rows: [[r.materialCode, r.materialName, r.warehouseCode ?? 'Tổng', r.closing, r.unit]] },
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_stock_card] không có biến động cho mã ${fmt(a.materialCode)}` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: { ...r, rows: r.rows.map((row) => ({ ...row, balance: null })) },
          block: `[TOOL get_stock_card | mã=${r.materialCode} | kỳ: ${r.from ?? 'đầu'}..${r.to} | tồn đầu=${r.opening} | nhập=${r.inbound} | xuất=${r.outbound} | tồn cuối=${r.closing} | asOf=${r.asOf}]\nChưa xác minh thứ tự ghi sổ; không cung cấp tồn sau từng giao dịch.\n${r.rows.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.direction} ${x.quantity}`).join('\n')}`,
          table: {
            title: `Thẻ kho ${r.materialCode}`,
            columns: ['Ngày', 'Chứng từ', 'Loại', 'Số lượng', 'Tồn sau (chưa xác minh)'],
            rows: r.rows.slice(0, 20).map((x) => [x.documentDate, x.documentNumber, x.operationType, x.quantity, '—']),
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: `[TOOL get_issued_by_project] cong trinh ${fmt(a.projectCode)} chưa có xuất kho` };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_issued_by_project | công trình=${r.projectCode} | tổng dòng=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.materialCode} ${x.quantity}`).join('\n')}`,
          table: {
            title: `Xuất cho ${r.projectCode}`,
            columns: ['Ngày', 'Chứng từ', 'Mã VT', 'Tên', 'Số lượng', 'Kho'],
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL list_recent_transactions] không có giao dịch phù hợp' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL list_recent_transactions | tổng=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.documentDate} ${x.documentNumber} ${x.operationType} ${x.direction} ${x.materialCode} ${x.quantity}`).join('\n')}`,
          table: {
            title: 'Nhật ký giao dịch',
            columns: ['Ngày', 'Chứng từ', 'Mã VT', 'Loại', 'Số lượng'],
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL list_stocktake_differences] không có chênh lệch' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL list_stocktake_differences | tổng=${r.total}]\n${r.items.slice(0, 10).map((x) => `${x.stockTakeNumber} ${x.materialCode} hệ thống ${x.systemQuantity} thực tế ${x.actualQuantity} chênh ${x.discrepancyQuantity}`).join('\n')}`,
          table: {
            title: 'Chênh lệch kiểm kê',
            columns: ['Phiếu', 'Kho', 'Mã VT', 'Hệ thống', 'Thực tế', 'Chênh'],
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
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL get_period_summary] không có số liệu kỳ này' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_period_summary | kỳ: ${r.from ?? 'đầu'}..${r.to} | asOf=${r.asOf}]\n${r.groups.slice(0, 10).map((g) => `${g.warehouseCode} ${g.materialCode} đầu ${g.opening} nhập ${g.inbound} xuất ${g.outbound} cuối ${g.closing}`).join('\n')}`,
          table: {
            title: `Nhập xuất tồn ${r.from ?? ''}..${r.to}`,
            columns: ['Kho', 'Mã VT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối'],
            rows: r.groups.slice(0, 20).map((g) => [g.warehouseCode, g.materialCode, g.opening, g.inbound, g.outbound, g.closing]),
          },
        };
      }
      case 'get_low_stock_alerts': {
        const r = await this.port.getLowStockAlerts({
          from: a.from ? String(a.from) : undefined,
          to: a.to ? String(a.to) : undefined,
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL get_low_stock_alerts] kỳ này không có dòng tồn cần cảnh báo' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL get_low_stock_alerts | kỳ: ${r.from ?? 'đầu'}..${r.to} | số tháng quan sát=${r.monthsObserved} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.warehouseCode} ${x.materialCode} tồn ${x.closing}${x.actualCountDate ? ` (thực kiểm ${x.actualCountDate.slice(0, 10)})` : ''} TB xuất/tháng ${x.avgOutboundPerMonth} nhóm ${x.groupCode} ngưỡng ${x.threshold} thiếu ${x.shortage} (${x.status})`).join('\n')}`,
          table: {
            title: `Cảnh báo tồn thấp ${r.from ?? ''}..${r.to}`,
            columns: ['Kho', 'Mã VT', 'Tồn', 'Ngày kiểm', 'TB xuất/tháng', 'Nhóm', 'Ngưỡng', 'Thiếu', 'Tình trạng'],
            rows: r.items.slice(0, 20).map((x) => [
              x.warehouseCode,
              x.materialCode,
              x.closing,
              x.actualCountDate ? x.actualCountDate.slice(0, 10) : '',
              x.avgOutboundPerMonth,
              x.groupCode,
              x.threshold,
              x.shortage,
              x.status,
            ]),
          },
        };
      }
      case 'list_reusable_recovered': {
        const r = await this.port.listReusableRecovered({
          warehouseCode: a.warehouseCode ? String(a.warehouseCode) : undefined,
          materialCode: a.materialCode ? String(a.materialCode) : undefined,
          limit: typeof a.limit === 'number' ? a.limit : 50,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL list_reusable_recovered] không có vật tư thu hồi đủ điều kiện tái sử dụng' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL list_reusable_recovered | tổng=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.warehouseCode} ${x.materialCode} SL ${x.quantity} (${x.condition})`).join('\n')}`,
          table: {
            title: 'Thu hồi tái sử dụng',
            columns: ['Kho', 'Mã VT', 'Tên', 'SL', 'Tình trạng', 'Ghi chú'],
            rows: r.items.slice(0, 20).map((x) => [x.warehouseCode, x.materialCode, x.materialName, x.quantity, x.condition, x.note]),
          },
        };
      }
      case 'search_audit': {
        const r = await this.port.searchAudit({
          action: a.action ? String(a.action) : undefined,
          entity: a.entity ? String(a.entity) : undefined,
          entityId: a.entityId ? String(a.entityId) : undefined,
          limit: typeof a.limit === 'number' ? a.limit : 20,
        });
        if (!r.items.length) {
          return { tool: p.tool, args: p.args, ok: false, errorCode: 'NO_DATA', block: '[TOOL search_audit] chưa có nhật ký hoạt động phù hợp' };
        }
        return {
          tool: p.tool, args: p.args, ok: true, raw: r,
          block: `[TOOL search_audit | tổng=${r.total} | asOf=${r.asOf}]\n${r.items.slice(0, 10).map((x) => `${x.createdAt} ${x.action} ${x.entity ?? ''} ${x.entityId ?? ''}`).join('\n')}`,
          table: {
            title: 'Nhật ký hoạt động',
            columns: ['Thời gian', 'Hành động', 'Đối tượng', 'Mã'],
            rows: r.items.slice(0, 20).map((x) => [x.createdAt, x.action, x.entity ?? '', x.entityId ?? '']),
          },
        };
      }
      default:
        return { tool: p.tool, args: p.args, ok: false, errorCode: 'UNKNOWN_TOOL' };
    }
  }
}
