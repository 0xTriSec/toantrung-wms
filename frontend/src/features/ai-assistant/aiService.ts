import { api } from '../../services/api';
import type {
  AiAuditSearchInput,
  AiAuditSearchResponse,
  AiChatResponse,
  AiLowStockInput,
  AiLowStockResponse,
  AiReportContext,
  AiReportInput,
  AiReportResponse,
  AiReusableInput,
  AiReusableResponse,
  AiSettings,
  AiStatus,
  AiUsageStats,
} from './ai.types';

export async function getAiStatus(): Promise<AiStatus> {
  const res = await api.get('/ai/status');
  return res.data as AiStatus;
}

export async function postAiChat(message: string, reportContext?: AiReportContext): Promise<AiChatResponse> {
  const res = await api.post('/ai/chat', { message, ...(reportContext ? { reportContext } : {}) });
  return res.data as AiChatResponse;
}

export async function postAiReport(input: AiReportInput): Promise<AiReportResponse> {
  const res = await api.post('/ai/reports', input);
  return res.data as AiReportResponse;
}

export async function postAiLowStock(input: AiLowStockInput): Promise<AiLowStockResponse> {
  const res = await api.post('/ai/reports/low-stock', input);
  return res.data as AiLowStockResponse;
}

export async function postAiReusable(input: AiReusableInput): Promise<AiReusableResponse> {
  const res = await api.post('/ai/reports/reusable', input);
  return res.data as AiReusableResponse;
}

export async function postAiAuditSearch(input: AiAuditSearchInput): Promise<AiAuditSearchResponse> {
  const res = await api.post('/ai/audit/search', input);
  return res.data as AiAuditSearchResponse;
}

export async function getAiSettings(): Promise<AiSettings> {
  const res = await api.get('/ai/settings');
  return res.data as AiSettings;
}

export async function patchAiSettings(patch: Partial<AiSettings>): Promise<AiSettings> {
  const res = await api.patch('/ai/settings', patch);
  return res.data as AiSettings;
}

export async function reindexAiKnowledge(): Promise<{ chunks: number; dir: string }> {
  const res = await api.post('/ai/knowledge/reindex');
  return res.data as { chunks: number; dir: string };
}

export async function getAiUsage(): Promise<AiUsageStats> {
  const res = await api.get('/ai/usage');
  return res.data as AiUsageStats;
}
