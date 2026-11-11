export interface ChatSource {
  file: string;
  section: string;
}

export interface AiChatResponse {
  answer: string;
  sources: ChatSource[];
  tables: unknown[];
  refused: boolean;
  refusalGroup: string | null;
  usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number } | null;
}

export interface AiStatus {
  enabled: boolean;
  docsOnlyMode: boolean;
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
