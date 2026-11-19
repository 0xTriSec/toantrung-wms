import { useEffect, useRef, useState } from 'react';
import { useAiChat } from './useAiChat';
import { getAiStatus } from './aiService';

const SUGGESTIONS = [
  'Module P2.5 có những kích thước nào?',
  'Tồn kho KCTY hiện tại gồm những gì?',
  'Thẻ kho của một mã vật tư xem như thế nào?',
  'Kiểm kê định kỳ thực hiện ra sao?',
  'Màn hình LED ngoài trời khác trong nhà ở điểm gì?',
];

export default function AiAssistantPanel({ onClose }: { onClose?: () => void }) {
  const { messages, loading, error, send } = useAiChat();
  const [input, setInput] = useState('');
  const [generalQaEnabled, setGeneralQaEnabled] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, loading]);

  useEffect(() => {
    let cancelled = false;
    getAiStatus()
      .then((s) => {
        if (!cancelled) setGeneralQaEnabled(!!s.generalQaEnabled);
      })
      .catch(() => {
        if (!cancelled) setGeneralQaEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = () => {
    const text = input.trim();
    if (!text) return;
    void send(text);
    setInput('');
  };

  return (
    <div className="ai-panel ai-panel-modern" aria-label="Mela AI beta">
      <div className="ai-panel-head">
        <div className="ai-brand">
          <span className="ai-avatar" aria-hidden="true">AI</span>
          <div className="ai-brand-text">
            <b>Mela AI beta</b>
            <small>{loading ? 'Đang trả lời…' : 'Sẵn sàng hỗ trợ kho'}</small>
          </div>
        </div>
        {onClose && (
          <button type="button" className="ai-close" onClick={onClose} aria-label="Đóng Mela AI beta">
            ✕
          </button>
        )}
      </div>

      <div className="ai-suggestions" aria-label="Câu hỏi gợi ý">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="ai-chip" onClick={() => void send(s)}>
            {s}
          </button>
        ))}
      </div>

      <div className="ai-messages" aria-live="polite" ref={listRef}>
        {messages.length === 0 && (
          <div className="ai-empty">
            <b>Xin chào! Tôi có thể giúp gì cho bạn?</b>
            <span>Hỏi về vật tư, tồn kho, thẻ kho, kiểm kê hoặc sản phẩm LED. Số liệu đều lấy từ kho thật.</span>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'ai-bubble ai-bubble-user' : 'ai-bubble ai-bubble-ai'}>
            {m.role === 'assistant' && m.answerMode === 'general' && (
              <div className="ai-general-tag" aria-label="Kiến thức chung">
                Kiến thức chung, không dựa trên dữ liệu công ty
              </div>
            )}
            <div className="ai-text">{m.text}</div>
            {m.role === 'assistant' && m.answerMode === 'general' && (
              <div className="ai-verify-hint">Hãy kiểm chứng với nguồn tin cậy. Không nhập thông tin nội bộ vào câu hỏi chung.</div>
            )}
            {m.role === 'assistant' && m.tables && m.tables.length > 0 && (
              <div className="ai-tables" aria-label="Số liệu">
                {m.tables.map((t, ti) => (
                  <div key={ti} className="ai-table-wrap">
                    <div className="ai-table-title">{t.title}</div>
                    <table className="ai-table">
                      <thead>
                        <tr>
                          {t.columns.map((c, ci) => (
                            <th key={ci}>{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {t.rows.map((r, ri) => (
                          <tr key={ri}>
                            {r.map((cell, ci) => (
                              <td key={ci}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="ai-bubble ai-bubble-ai ai-typing" aria-label="Đang trả lời">
            <span /><span /><span />
          </div>
        )}
        {error && (
          <div className="ai-error" role="alert">
            {error}
          </div>
        )}
      </div>

      <p className="ai-disclaimer">Kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình.</p>
      <div className="ai-input-row">
        <input
          aria-label="Nhập câu hỏi cho Mela AI beta"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          placeholder={generalQaEnabled ? 'Hỏi kho hoặc kiến thức chung — đừng nhập thông tin nội bộ vào câu hỏi chung…' : 'Hỏi về vật tư, tồn kho, kiểm kê, sản phẩm LED…'}
          maxLength={2000}
        />
        <button type="button" className="ai-send" onClick={submit} disabled={loading || !input.trim()} aria-label="Gửi câu hỏi">
          Gửi
        </button>
      </div>
    </div>
  );
}
