import { normalizeVietnamese } from '../policy/scope-policy';

export type DataToolName =
  | 'get_stock_balance'
  | 'get_stock_card'
  | 'get_issued_by_project'
  | 'list_recent_transactions'
  | 'list_stocktake_differences'
  | 'get_period_summary'
  | 'get_low_stock_alerts'
  | 'list_reusable_recovered'
  | 'search_audit';

export interface PlannedTool {
  tool: DataToolName;
  args: Record<string, string | number>;
  reason: string;
}

/** Tach ma theo dang MA KHO: chu hoa, so, ., _, -, / (giua tu 2-50 ky tu). */
function extractCodes(normalized: string): string[] {
  const found = normalized.match(/[a-z0-9][a-z0-9._/-]{1,49}/g) ?? [];
  const stop = new Set([
    'ton', 'kho', 'the', 'nhat', 'ky', 'bao', 'cao', 'xuat', 'nhap', 'kiem', 'ke',
    'cong', 'trinh', 'vat', 'tu', 'lieu', 'cho', 'cua', 'la', 'gi', 'nao', 'bao', 'nhieu',
    'hien', 'tai', 'gom', 'hien', 'nay', 'thang', 'tuan', 'ngay', 'can', 'xem', 'giup',
    'toi', 'ban', 'thong', 'ke', 'so', 'du', 'voi', 'theo', 'trong', 'ky', 'ma', 'lo',
  ]);
  const out = new Set<string>();
  for (const c of found) {
    if (stop.has(c)) continue;
    const hasLetter = /[a-z]/.test(c);
    const hasDigit = /[0-9]/.test(c);
    if ((hasLetter && hasDigit) || /^[a-z]{1,4}[0-9-]/.test(c)) out.add(c);
  }
  return [...out];
}

function extractDateRange(rawQuestion: string, normalized: string): { from?: string; to?: string } {
  const iso = [...rawQuestion.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)].map((m) => m[0]);
  if (iso.length >= 2) return { from: iso[0], to: iso[1] };
  if (iso.length === 1) {
    if (normalized.includes('tu') || normalized.includes('from')) return { from: iso[0] };
    return { to: iso[0] };
  }
  // normalizeVietnamese bien 2026-11-01 thanh "2026 11 01" -> ghep lai.
  const spaced = [...normalized.matchAll(/\b(\d{4})\s+(\d{1,2})\s+(\d{1,2})\b/g)].map(
    (m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`,
  );
  if (spaced.length >= 2) return { from: spaced[0], to: spaced[1] };
  if (spaced.length === 1) {
    if (normalized.includes('tu') || normalized.includes('from')) return { from: spaced[0] };
    return { to: spaced[0] };
  }
  return {};
}

function hasAny(normalized: string, words: string[]): boolean {
  return words.some((w) => normalized.includes(w));
}

/**
 * Lap ke hoach tool bang quy tac tieng Viet (khong de mo hinh tu quyet).
 * Thu tu uu tien: the kho > ton kho > xuat theo cong trinh > nhat ky/giao dich
 * > chenh lech kiem ke > bao cao/tong hop ky.
 */
export function planDataTools(
  question: string,
  reportContext?: { type?: string; from?: string; to?: string; warehouseCode?: string; materialCode?: string; projectCode?: string },
): PlannedTool[] {
  const normalized = normalizeVietnamese(question);
  const codes = extractCodes(normalized);
  const range = extractDateRange(question, normalized);
  const from = reportContext?.from ?? range.from;
  const to = reportContext?.to ?? range.to;
  const plans: PlannedTool[] = [];

  const wantsCard = hasAny(normalized, ['the kho', 'lich su nhap xuat', 'bien dong cua ma', 'the kho cua']);
  const wantsBalance = hasAny(normalized, ['ton kho', 'ton hien tai', 'ton bao nhieu', 'con bao nhieu', 'ton cuoi ky', 'ton dau ky']) || hasAny(normalized, ['ton']);
  const wantsProject = hasAny(normalized, ['cong trinh', 'du an', 'da cap', 'da xuat cho']);
  const wantsJournal = hasAny(normalized, ['nhat ky', 'giao dich gan day', 'giao dich moi', 'bien dong gan day']);
  const wantsDiff = hasAny(normalized, ['chenh lech', 'kiem ke', 'thua thieu']);
  const wantsLowStock = hasAny(normalized, ['duoi nguong', 'sap cham nguong', 'het hang', 'can nhap', 'goi y nhap', 'canh bao ton', 'nguong canh bao']);
  const wantsReusable = hasAny(normalized, ['thu hoi', 'tai su dung', 'goi y xuat', 'vat tu thu hoi']);
  const wantsAudit = hasAny(normalized, ['nhat ky hoat dong', 'da tao lenh', 'lich su tao phieu', 'audit']);
  const wantsSummary = hasAny(normalized, ['bao cao', 'tong nhap', 'tong xuat', 'nhap xuat ton', 'tom tat bao cao', 'bao cao dang xem']);

  const firstCode = codes[0];
  const warehouseHint = reportContext?.warehouseCode;
  const materialHint = reportContext?.materialCode;
  const projectHint = reportContext?.projectCode;

  if (wantsCard && (firstCode || materialHint)) {
    plans.push({
      tool: 'get_stock_card',
      args: {
        materialCode: (materialHint ?? firstCode ?? '').toUpperCase(),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        pageSize: 20,
      },
      reason: 'Hoi the kho mot ma',
    });
    return plans;
  }
  if (wantsProject) {
    const projectCode = (projectHint ?? firstCode ?? '').toUpperCase();
    if (projectCode) {
      plans.push({
        tool: 'get_issued_by_project',
        args: {
          projectCode,
          ...(firstCode && firstCode !== projectCode.toLowerCase() ? { materialCode: firstCode.toUpperCase() } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          pageSize: 20,
        },
        reason: 'Hoi vat tu xuat theo cong trinh',
      });
      return plans;
    }
  }
  if (wantsAudit) {
    plans.push({
      tool: 'search_audit',
      args: {
        ...(firstCode ? { entityId: firstCode.toUpperCase() } : {}),
        limit: 20,
      },
      reason: 'Hoi nhat ky hoat dong tao lenh',
    });
    return plans;
  }
  if (wantsJournal) {
    plans.push({
      tool: 'list_recent_transactions',
      args: {
        ...(firstCode || materialHint ? { materialCode: (materialHint ?? firstCode ?? '').toUpperCase() } : {}),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        ...(projectHint ? { projectCode: projectHint } : {}),
        limit: 20,
      },
      reason: 'Hoi nhat ky giao dich',
    });
    return plans;
  }
  if (wantsDiff) {
    plans.push({
      tool: 'list_stocktake_differences',
      args: {
        ...(firstCode || materialHint ? { materialCode: (materialHint ?? firstCode ?? '').toUpperCase() } : {}),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        limit: 20,
      },
      reason: 'Hoi chenh lech kiem ke',
    });
    return plans;
  }
  if (wantsLowStock) {
    plans.push({
      tool: 'get_low_stock_alerts',
      args: {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        ...(materialHint ?? firstCode ? { materialCode: (materialHint ?? firstCode ?? '').toUpperCase() } : {}),
      },
      reason: 'Hoi goi y nhap kho duoi nguong BA',
    });
    return plans;
  }
  if (wantsReusable) {
    plans.push({
      tool: 'list_reusable_recovered',
      args: {
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        ...(materialHint ?? firstCode ? { materialCode: (materialHint ?? firstCode ?? '').toUpperCase() } : {}),
        limit: 50,
      },
      reason: 'Hoi vat tu thu hoi tai su dung',
    });
    return plans;
  }
  if (wantsAudit) {
    plans.push({
      tool: 'search_audit',
      args: {
        ...(firstCode ? { entityId: firstCode.toUpperCase() } : {}),
        limit: 20,
      },
      reason: 'Hoi nhat ky hoat dong tao lenh',
    });
    return plans;
  }
  if (wantsSummary || reportContext?.type) {
    plans.push({
      tool: 'get_period_summary',
      args: {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        ...(materialHint ?? firstCode ? { materialCode: (materialHint ?? firstCode ?? '').toUpperCase() } : {}),
      },
      reason: 'Hoi bao cao nhap xuat ton',
    });
    return plans;
  }
  if (wantsBalance && (firstCode || materialHint)) {
    plans.push({
      tool: 'get_stock_balance',
      args: {
        materialCode: (materialHint ?? firstCode ?? '').toUpperCase(),
        ...(warehouseHint ? { warehouseCode: warehouseHint } : {}),
        ...(to ? { asOf: to } : {}),
      },
      reason: 'Hoi ton kho mot ma',
    });
    return plans;
  }
  return plans;
}
