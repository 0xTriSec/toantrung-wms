import { useCallback, useState } from 'react';
import { postAiChat } from './aiService';
import type { AiChatTable, AiReportContext } from './ai.types';

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  refused?: boolean;
  answerMode?: 'business' | 'general';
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
        { role: 'assistant', text: res.answer, refused: res.refused, answerMode: res.answerMode ?? 'business', sources: res.answerMode === 'general' ? [] : res.sources, tables: res.tables },
      ]);
    } catch (e: any) {
      const status = e?.response?.status;
      const code = e?.response?.data?.code;
      if (status === 403 && code === 'AI_DISABLED') {
        setError('Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.');
      } else if (status === 429) {
        setError('Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.');
      } else if (status === 403) {
        setError(e?.response?.data?.message ?? 'Bạn không có quyền xem dữ liệu này.');
      } else {
        setError(e?.response?.data?.message ?? 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.');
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
