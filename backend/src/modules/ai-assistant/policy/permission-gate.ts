import { AI_CONFIG_PERMISSION, AI_USE_PERMISSION, AI_USAGE_VIEW_PERMISSION } from '../ai-config-permission';

/** Bang tool GĐ1: chi co search_knowledge; GĐ2 mo rong theo AI-03 muc 3; GĐ4 them canh bao nguong. */
export const AI_TOOL_PERMISSIONS: Record<string, string[]> = {
  search_knowledge: [AI_USE_PERMISSION],
  get_stock_balance: ['stock:view'],
  get_stock_card: ['stock:view'],
  get_issued_by_project: ['outbound:view'],
  list_recent_transactions: ['journal:view'],
  list_stocktake_differences: ['stocktake:manage'],
  get_period_summary: ['stock:view', 'outbound:view'],
  get_low_stock_alerts: ['stock:view'],
  list_reusable_recovered: ['stock:view'],
  search_audit: ['history:view'],
};

export function aiRoutePermissions(kind: 'chat' | 'settings' | 'usage'): string[] {
  if (kind === 'settings') return [AI_CONFIG_PERMISSION];
  if (kind === 'usage') return [AI_USAGE_VIEW_PERMISSION];
  return [AI_USE_PERMISSION];
}

/** Kiem tra quyen tool theo quyen cua nguoi hoi, KHONG de mo hinh tu quyet. */
export function canUseTool(tool: string, userPermissions: string[]): boolean {
  const required = AI_TOOL_PERMISSIONS[tool];
  if (!required) return false;
  return required.every((p) => userPermissions.includes(p));
}
