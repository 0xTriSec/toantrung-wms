import { useState } from 'react';
import { postAiReport } from './aiService';
import type { AiReportInput, AiReportResponse, AiReportType } from './ai.types';

const TYPES: { value: AiReportType; label: string }[] = [
  { value: 'daily', label: 'Ngày' },
  { value: 'weekly', label: 'Tuần' },
  { value: 'monthly', label: 'Tháng' },
  { value: 'custom', label: 'Tuỳ chỉnh' },
];

export default function AiReportPage() {
  const [type, setType] = useState<AiReportType>('weekly');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [warehouseCode, setWarehouseCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiReportResponse | null>(null);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const input: AiReportInput = {
        type,
        ...(from.trim() ? { from: from.trim() } : {}),
        ...(to.trim() ? { to: to.trim() } : {}),
        ...(warehouseCode.trim() ? { warehouseCode: warehouseCode.trim() } : {}),
        ...(materialCode.trim() ? { materialCode: materialCode.trim() } : {}),
      };
      const res = await postAiReport(input);
      setResult(res);
    } catch (e: any) {
      const status = e?.response?.status;
      const code = e?.response?.data?.code;
      if (status === 403 && code === 'AI_DISABLED') setError('Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.');
      else if (status === 429) setError('Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.');
      else if (status === 403) setError(e?.response?.data?.message ?? 'Bạn không có quyền xem dữ liệu này.');
      else setError(e?.response?.data?.message ?? 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dashboard-main ai-report-page">
      <div className="page-head">
        <div>
          <div className="breadcrumb">Báo cáo / Mela AI beta</div>
          <h1 className="page-title">Báo cáo Mela AI beta nhập xuất tồn</h1>
          <p className="page-subtitle">Số liệu do backend tính từ kho thật, AI chỉ diễn giải. Không bịa số.</p>
        </div>
      </div>

      <section className="card" aria-label="Bộ lọc báo cáo AI">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <label>
            Kỳ báo cáo
            <select value={type} onChange={(e) => setType(e.target.value as AiReportType)} style={{ width: '100%' }}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>
          <label>
            Từ ngày (YYYY-MM-DD)
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="2026-11-01" style={{ width: '100%' }} />
          </label>
          <label>
            Đến ngày (YYYY-MM-DD)
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="2026-11-30" style={{ width: '100%' }} />
          </label>
          <label>
            Kho (ví dụ KCTY)
            <input value={warehouseCode} onChange={(e) => setWarehouseCode(e.target.value)} placeholder="KCTY" style={{ width: '100%' }} />
          </label>
          <label>
            Mã vật tư (ví dụ LED-P3-01)
            <input value={materialCode} onChange={(e) => setMaterialCode(e.target.value)} placeholder="LED-P3-01" style={{ width: '100%' }} />
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={loading}>
            {loading ? 'Đang tổng hợp…' : 'Tổng hợp báo cáo'}
          </button>
        </div>
      </section>

      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>
      )}

      {result && (
        <section className="card" aria-label="Kết quả báo cáo AI" style={{ marginTop: 12 }}>
          <p><b>Kỳ:</b> {result.period.from}..{result.period.to} ({result.period.type})</p>
          {result.refused ? (
            <p>{result.summary}</p>
          ) : (
            <>
              <p>{result.summary}</p>
              {result.highlights.length > 0 && (
                <ul>
                  {result.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
              {result.tables.map((t, ti) => (
                <div key={ti} style={{ overflowX: 'auto', marginTop: 12 }}>
                  <b>{t.title}</b>
                  <table className="ai-table">
                    <thead>
                      <tr>{t.columns.map((c, ci) => (<th key={ci}>{c}</th>))}</tr>
                    </thead>
                    <tbody>
                      {t.rows.map((r, ri) => (
                        <tr key={ri}>{r.map((cell, ci) => (<td key={ci}>{cell}</td>))}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {!result.tables.length && <p>Đã kiểm tra kho thật nhưng kỳ này chưa có số liệu phù hợp.</p>}
            </>
          )}
          <p className="ai-disclaimer">Kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình.</p>
        </section>
      )}
    </div>
  );
}
