import { useState } from 'react';
import { useAiChat } from './useAiChat';

const SUGGESTIONS = [
  'Module P2.5 co nhung kich thuoc nao?',
  'Ton kho KCTY hien tai gom nhung gi?',
  'The kho cua mot ma vat tu xem nhu the nao?',
  'Kiem ke dinh ky thuc hien ra sao?',
  'Man hinh LED ngoai troi khac trong nha o diem gi?',
];

export default function AiAssistantPanel({ onClose }: { onClose?: () => void }) {
  const { messages, loading, error, send } = useAiChat();
  const [input, setInput] = useState('');

  const submit = () => {
    void send(input);
    setInput('');
  };

  return (
    <div className="ai-panel" aria-label="Tro ly AI">
      <div className="ai-panel-head">
        <b>Tro ly AI</b>
        {onClose && (
          <button type="button" className="btn btn-secondary" onClick={onClose} aria-label="Dong tro ly AI">
            Dong
          </button>
        )}
      </div>
      <div className="ai-suggestions" aria-label="Cau hoi goi y">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="btn btn-secondary ai-suggest" onClick={() => void send(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="ai-messages" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'ai-msg ai-user' : 'ai-msg ai-assistant'}>
            <div className="ai-text">{m.text}</div>
            {m.role === 'assistant' && m.tables && m.tables.length > 0 && (
              <div className="ai-tables" aria-label="So lieu">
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
            {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
              <div className="ai-sources" aria-label="Nguon">
                <span>Nguon:</span>
                <ul>
                  {m.sources.map((s, j) => (
                    <li key={j}>
                      {s.file} — {s.section}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
        {loading && <div className="ai-msg ai-assistant">Dang tra loi...</div>}
        {error && (
          <div className="ai-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <p className="ai-disclaimer">Ket qua do AI soan, hay doi chieu so lieu tren man hinh.</p>
      <div className="ai-input-row">
        <input
          aria-label="Nhap cau hoi cho tro ly AI"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          placeholder="Hoi ve vat tu, ton kho, kiem ke, san pham LED..."
          maxLength={2000}
        />
        <button type="button" className="btn btn-primary" onClick={submit} disabled={loading || !input.trim()}>
          Gui
        </button>
      </div>
    </div>
  );
}
