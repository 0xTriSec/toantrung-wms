export interface ChatSource {
  file: string;
  section: string;
}

export interface AiChatTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface AiReportContext {
  type?: string;
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
  projectCode?: string;
}

export interface AiChatResponse {
  answer: string;
  sources: ChatSource[];
  tables: AiChatTable[];
  refused: boolean;
  refusalGroup: string | null;
  answerMode?: 'business' | 'general';
  usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | null;
}

export type AiReportType = 'daily' | 'weekly' | 'monthly' | 'custom';

export interface AiReportInput {
  type: AiReportType;
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
}

export interface AiReportResponse {
  summary: string;
  tables: AiChatTable[];
  highlights: string[];
  period: { type: string; from: string; to: string };
  refused: boolean;
  refusalGroup: string | null;
  usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | null;
}

export interface AiLowStockInput {
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
}

export interface AiLowStockResponse {
  summary: string;
  tables: AiChatTable[];
  highlights: string[];
  period: { from: string | null; to: string };
  monthsObserved: string;
  refused: boolean;
  refusalGroup: string | null;
}

export interface AiReusableInput {
  warehouseCode?: string;
  materialCode?: string;
}

export interface AiReusableResponse {
  summary: string;
  tables: AiChatTable[];
  highlights: string[];
  refused: boolean;
  refusalGroup: string | null;
}

export interface AiAuditSearchInput {
  action?: string;
  entity?: string;
  entityId?: string;
}

export interface AiAuditItem {
  id: string;
  actorId: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  createdAt: string;
}

export interface AiAuditSearchResponse {
  tables: AiChatTable[];
  items: AiAuditItem[];
  refused: boolean;
  refusalGroup: string | null;
}

export interface AiStatus {
  enabled: boolean;
  docsOnlyMode: boolean;
  generalQaEnabled: boolean;
}

export interface AiSettings {
  id: string;
  enabled: boolean;
  docsOnlyMode: boolean;
  dailyLimitPerUser: number;
  dailyTokenBudget: number;
  model: string;
  updatedBy: string | null;
  updatedAt: string;
}

export interface AiUsageStats {
  total: number;
  tokens: number;
  refused: number;
  byRefusal: Record<string, number>;
  days: number;
}
