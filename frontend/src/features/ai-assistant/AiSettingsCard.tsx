import { useEffect, useState } from 'react';
import { getAiSettings, patchAiSettings, reindexAiKnowledge, getAiUsage } from './aiService';
import type { AiSettings, AiUsageStats } from './ai.types';

export default function AiSettingsCard() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [usage, setUsage] = useState<AiUsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, u] = await Promise.all([getAiSettings(), getAiUsage()]);
      setSettings(s);
      setUsage(u);
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Khong tai duoc cai dat AI.');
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
      setNotice(next.enabled ? 'Da bat Tro ly AI.' : 'Da tat Tro ly AI.');
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Doi cai dat that bai.');
    }
  };

  const reindex = async () => {
    setNotice(null);
    try {
      const r = await reindexAiKnowledge();
      setNotice(`Da nap lai tri thuc: ${r.chunks} doan.`);
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Nap lai tri thuc that bai.');
    }
  };

  if (loading) return <div className="card ai-card">Dang tai cai dat AI...</div>;
  if (error) return <div className="card ai-card ai-error">{error}</div>;
  if (!settings) return null;

  return (
    <section className="card ai-card" aria-label="Cai dat Tro ly AI">
      <h3>Tro ly AI</h3>
      <p className="ai-disclaimer">Ket qua do AI soan, hay doi chieu so lieu tren man hinh.</p>
      <div className="ai-settings-row">
        <span>Trang thai: {settings.enabled ? 'Dang bat' : 'Dang tat'}</span>
        <button type="button" className="btn btn-primary" onClick={() => void toggle()}>
          {settings.enabled ? 'Tat' : 'Bat'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => void reindex()}>
          Nap lai tri thuc
        </button>
      </div>
      <div className="ai-settings-row">
        <span>Che do tai lieu: {settings.docsOnlyMode ? 'Bat' : 'Tat'}</span>
        <span>
          Gioi han/nguoi/ngay: {settings.dailyLimitPerUser} — Tran token/ngay: {settings.dailyTokenBudget}
        </span>
        <span>Model: {settings.model}</span>
      </div>
      {usage && (
        <div className="ai-settings-row">
          <span>
            7 ngay: {usage.total} luot — {usage.tokens} token — {usage.refused} tu choi
          </span>
        </div>
      )}
      {notice && <div className="ai-notice">{notice}</div>}
    </section>
  );
}
