/** Định nghĩa tool GĐ2 theo AI-03 mục 3: 1 tool tri thức + 6 tool dữ liệu chỉ-đọc. */

export interface ToolDefinition {
  name: string;
  description: string;
  permissions: string[];
}

export const SEARCH_KNOWLEDGE_TOOL: ToolDefinition = {
  name: 'search_knowledge',
  description: 'Tìm trong tài liệu nội bộ ai/knowledge',
  permissions: ['ai:use'],
};

export const GET_STOCK_BALANCE_TOOL: ToolDefinition = {
  name: 'get_stock_balance',
  description: 'Tồn theo mã vật tư, kho, lô, ngày (stock:view)',
  permissions: ['stock:view'],
};

export const GET_STOCK_CARD_TOOL: ToolDefinition = {
  name: 'get_stock_card',
  description: 'Thẻ kho một mã trong kỳ (stock:view)',
  permissions: ['stock:view'],
};

export const GET_ISSUED_BY_PROJECT_TOOL: ToolDefinition = {
  name: 'get_issued_by_project',
  description: 'Vật tư đã xuất cho công trình (outbound:view)',
  permissions: ['outbound:view'],
};

export const LIST_RECENT_TRANSACTIONS_TOOL: ToolDefinition = {
  name: 'list_recent_transactions',
  description: 'Giao dịch gần đây (journal:view)',
  permissions: ['journal:view'],
};

export const LIST_STOCKTAKE_DIFFS_TOOL: ToolDefinition = {
  name: 'list_stocktake_differences',
  description: 'Chênh lệch kiểm kê (stocktake:manage)',
  permissions: ['stocktake:manage'],
};

export const GET_PERIOD_SUMMARY_TOOL: ToolDefinition = {
  name: 'get_period_summary',
  description: 'Tổng nhập, xuất, tồn kỳ do backend tính (stock:view, outbound:view)',
  permissions: ['stock:view', 'outbound:view'],
};

export const GET_LOW_STOCK_ALERTS_TOOL: ToolDefinition = {
  name: 'get_low_stock_alerts',
  description: 'Cảnh báo tồn thấp theo ngưỡng BA A-H (stock:view)',
  permissions: ['stock:view'],
};

export const LIST_REUSABLE_RECOVERED_TOOL: ToolDefinition = {
  name: 'list_reusable_recovered',
  description: 'Vật tư thu hồi đủ điều kiện tái sử dụng (stock:view)',
  permissions: ['stock:view'],
};

export const SEARCH_AUDIT_TOOL: ToolDefinition = {
  name: 'search_audit',
  description: 'Tra cứu nhật ký hoạt động: lệnh nhập/xuất và đợt kiểm kê (history:view)',
  permissions: ['history:view'],
};

export const TOOL_REGISTRY: ToolDefinition[] = [
  SEARCH_KNOWLEDGE_TOOL,
  GET_STOCK_BALANCE_TOOL,
  GET_STOCK_CARD_TOOL,
  GET_ISSUED_BY_PROJECT_TOOL,
  LIST_RECENT_TRANSACTIONS_TOOL,
  LIST_STOCKTAKE_DIFFS_TOOL,
  GET_PERIOD_SUMMARY_TOOL,
  GET_LOW_STOCK_ALERTS_TOOL,
  LIST_REUSABLE_RECOVERED_TOOL,
  SEARCH_AUDIT_TOOL,
];
