import { useCallback, useState } from 'react';
import { postAiChat } from './aiService';
import type { AiChatTable, AiReportContext } from './ai.types';

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  refused?: boolean;
  sources?: { file: string; section: string }[];
  tables?: AiChatTable[];
}

export function useAiChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(async (message: string, reportContext?: AiReportContext) => {
    const text = message.trim();
    if (!text || loading) return;
    setLoading(true);
    setError(null);
    setMessages((prev) => [...prev, { role: 'user', text }]);
    try {
      const res = await postAiChat(text, reportContext);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, refused: res.refused, sources: res.sources, tables: res.tables },
      ]);
    } catch (e: any) {
      const status = e?.response?.status;
      const code = e?.response?.data?.code;
      if (status === 403 && code === 'AI_DISABLED') {
        setError('Tro ly AI dang tat. Vui long lien he quan tri vien de bat.');
      } else if (status === 429) {
        setError('Ban da dung het luot hoi hom nay. Vui long quay lai vao ngay mai.');
      } else if (status === 403) {
        setError(e?.response?.data?.message ?? 'Ban khong co quyen xem du lieu nay.');
      } else {
        setError(e?.response?.data?.message ?? 'Tro ly AI tam thoi khong kha dung. Vui long thu lai sau.');
      }
    } finally {
      setLoading(false);
    }
  }, [loading]);

  const reset = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return { messages, loading, error, send, reset };
}
