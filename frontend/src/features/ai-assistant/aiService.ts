import { api } from '../../services/api';
import type { AiChatResponse, AiSettings, AiStatus, AiUsageStats } from './ai.types';

export async function getAiStatus(): Promise<AiStatus> {
  const res = await api.get('/ai/status');
  return res.data as AiStatus;
}

export async function postAiChat(message: string): Promise<AiChatResponse> {
  const res = await api.post('/ai/chat', { message });
  return res.data as AiChatResponse;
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
