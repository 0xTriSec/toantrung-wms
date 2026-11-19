import { useEffect, useState } from 'react';
import { getAiSettings, getAiStatus, patchAiSettings, reindexAiKnowledge } from './aiService';
import type { AiSettings } from './ai.types';

export default function AiSettingsCard() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [generalQaEnabled, setGeneralQaEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, st] = await Promise.all([getAiSettings(), getAiStatus().catch(() => null)]);
      setSettings(s);
      setGeneralQaEnabled(!!st?.generalQaEnabled);
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Không tải được cài đặt AI.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggle = async () => {
    if (!settings) return;
    setNotice(null);
    try {
      const next = await patchAiSettings({ enabled: !settings.enabled });
      setSettings(next);
      setNotice(next.enabled ? 'Đã bật Mela AI beta.' : 'Đã tắt Mela AI beta.');
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Đổi cài đặt thất bại.');
    }
  };

  const reindex = async () => {
    setNotice(null);
    try {
      const r = await reindexAiKnowledge();
      setNotice(`Đã nạp lại tri thức: ${r.chunks} đoạn.`);
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Nạp lại tri thức thất bại.');
    }
  };

  if (loading) return <div className="card ai-card">Đang tải cài đặt AI…</div>;
  if (error) return <div className="card ai-card ai-error">{error}</div>;
  if (!settings) return null;

  return (
    <section className="card ai-card" aria-label="Cài đặt Mela AI beta">
      <h3>Mela AI beta</h3>
      <p className="ai-disclaimer">Kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình.</p>
      <div className="ai-settings-row ai-switch-row">
        <div className="ai-switch-text">
          <b>Kích hoạt Mela AI beta</b>
          <small>{settings.enabled ? 'Đang bật — nhân viên có quyền ai:use có thể hỏi đáp.' : 'Đang tắt — nút Mela AI beta sẽ ẩn trên thanh trên cùng.'}</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Bật tắt Mela AI beta"
          className={settings.enabled ? 'ai-switch is-on' : 'ai-switch'}
          onClick={() => void toggle()}
        >
          <span className="ai-knob" aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => void reindex()}>
          Nạp lại tri thức
        </button>
      </div>
      <p className="ai-reindex-hint">
        Nạp lại tri thức: đọc lại toàn bộ tài liệu trong thư mục tri thức để Mela AI beta học nội dung mới.
        Dùng khi bạn vừa thêm/sửa tài liệu sản phẩm, quy trình kho mà hỏi AI vẫn trả lời thiếu hoặc cũ.
      </p>
      <div className="ai-settings-row">
        <span>Chế độ hỏi chung: {generalQaEnabled ? 'Bật' : 'Tắt'} (chỉ đọc, theo /ai/status)</span>
      </div>
      {notice && <div className="ai-notice">{notice}</div>}
    </section>
  );
}
