/** Dinh nghia tool GĐ2 theo AI-03 muc 3: 1 tool tri thuc + 6 tool du lieu chi-doc. */

export interface ToolDefinition {
  name: string;
  description: string;
  permissions: string[];
}

export const SEARCH_KNOWLEDGE_TOOL: ToolDefinition = {
  name: 'search_knowledge',
  description: 'Tim trong tai lieu noi bo ai/knowledge',
  permissions: ['ai:use'],
};

export const GET_STOCK_BALANCE_TOOL: ToolDefinition = {
  name: 'get_stock_balance',
  description: 'Ton theo ma vat tu, kho, lo, ngay (stock:view)',
  permissions: ['stock:view'],
};

export const GET_STOCK_CARD_TOOL: ToolDefinition = {
  name: 'get_stock_card',
  description: 'The kho mot ma trong ky (stock:view)',
  permissions: ['stock:view'],
};

export const GET_ISSUED_BY_PROJECT_TOOL: ToolDefinition = {
  name: 'get_issued_by_project',
  description: 'Vat tu da xuat cho cong trinh (outbound:view)',
  permissions: ['outbound:view'],
};

export const LIST_RECENT_TRANSACTIONS_TOOL: ToolDefinition = {
  name: 'list_recent_transactions',
  description: 'Giao dich gan day (journal:view)',
  permissions: ['journal:view'],
};

export const LIST_STOCKTAKE_DIFFS_TOOL: ToolDefinition = {
  name: 'list_stocktake_differences',
  description: 'Chenh lech kiem ke (stocktake:manage)',
  permissions: ['stocktake:manage'],
};

export const GET_PERIOD_SUMMARY_TOOL: ToolDefinition = {
  name: 'get_period_summary',
  description: 'Tong nhap, xuat, ton ky do backend tinh (stock:view, outbound:view)',
  permissions: ['stock:view', 'outbound:view'],
};

export const TOOL_REGISTRY: ToolDefinition[] = [
  SEARCH_KNOWLEDGE_TOOL,
  GET_STOCK_BALANCE_TOOL,
  GET_STOCK_CARD_TOOL,
  GET_ISSUED_BY_PROJECT_TOOL,
  LIST_RECENT_TRANSACTIONS_TOOL,
  LIST_STOCKTAKE_DIFFS_TOOL,
  GET_PERIOD_SUMMARY_TOOL,
];
