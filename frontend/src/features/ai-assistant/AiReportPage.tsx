import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import '../stock-report/report-liquid-glass.css';
import { postAiAuditSearch, postAiLowStock, postAiReport, postAiReusable } from './aiService';
import type { AiAuditItem, AiLowStockResponse, AiReportInput, AiReportResponse, AiReportType, AiReusableResponse } from './ai.types';

const TYPES: { value: AiReportType; label: string }[] = [
  { value: 'daily', label: 'Ngày' },
  { value: 'weekly', label: 'Tuần' },
  { value: 'monthly', label: 'Tháng' },
  { value: 'custom', label: 'Tuỳ chỉnh' },
];

const BLUE = '#0756a6';
const BORDER = '#dbe5ef';
const MUTED = '#64748b';

const boxStyle: React.CSSProperties = { background: 'rgb(255 255 255 / 92%)', border: `1px solid ${BORDER}`, borderRadius: 14 };
const inputStyle: React.CSSProperties = { width: '100%', padding: '10px 12px', minHeight: 42, border: '1px solid #dbe6f1', borderRadius: 10, background: 'rgb(255 255 255 / 92%)', color: '#243d55', fontSize: 13.5, fontWeight: 500, boxSizing: 'border-box' };
const buttonStyle: React.CSSProperties = { padding: '10px 20px', minHeight: 42, border: `1px solid ${BORDER}`, borderRadius: 999, background: '#fff', color: BLUE, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' };
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 700, color: '#243d55' };

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function todayVn(): string { return toVnDate(new Date()); }
function weekRangeOf(anchor: string): { from: string; to: string } {
  const d = new Date(`${anchor}T00:00:00+07:00`);
  const monday = new Date(d.getTime() - (((d.getUTCDay() + 1) % 7 + 6) % 7) * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return { from: toVnDate(monday), to: toVnDate(sunday) };
}
function monthRangeOf(anchorMonth: string): { from: string; to: string } {
  const [y, m] = anchorMonth.split('-').map(Number);
  if (!y || !m) return { from: '', to: '' };
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
}
const num = (v: string): number => { const n = Number.parseFloat(v); return Number.isFinite(n) ? n : 0; };
const fmtN = (v: number) => v.toLocaleString('vi-VN');

type MainTab = 'period' | 'lowstock' | 'reusable';

export default function AiReportPage() {
  const today = useMemo(() => todayVn(), []);
  const defaultWeek = useMemo(() => weekRangeOf(today), [today]);
  const defaultMonth = useMemo(() => monthRangeOf(today.slice(0, 7)), [today]);

  const [tab, setTab] = useState<MainTab>('period');
  const [type, setType] = useState<AiReportType>('weekly');
  const [from, setFrom] = useState(defaultWeek.from);
  const [to, setTo] = useState(defaultWeek.to);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [warehouseCode, setWarehouseCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<AiReportResponse | null>(null);
  const [low, setLow] = useState<AiLowStockResponse | null>(null);
  const [reuse, setReuse] = useState<AiReusableResponse | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [audits, setAudits] = useState<AiAuditItem[]>([]);
  const [appliedLabel, setAppliedLabel] = useState('');

  const switchType = (next: AiReportType) => {
    setType(next); setError(null);
    if (next === 'daily') { setFrom(today); setTo(today); }
    else if (next === 'weekly') { setFrom(defaultWeek.from); setTo(defaultWeek.to); }
    else if (next === 'monthly') { setFrom(defaultMonth.from); setTo(defaultMonth.to); }
    else { setFrom(''); setTo(''); }
  };
  const invalidPeriod = type === 'custom' ? !from || !to || from > to : type === 'daily' ? !from : !from || !to || from > to;

  const submitPeriod = async () => {
    if (invalidPeriod) { setError('Kỳ báo cáo chưa hợp lệ. Với tuỳ chỉnh, Từ ngày phải có, Đến ngày phải có và Từ ≤ Đến.'); return; }
    setLoading(true); setError(null);
    try {
      let input: AiReportInput;
      if (type === 'daily') input = { type, from: from || today };
      else if (type === 'monthly' && month && (!from || !to)) { const r = monthRangeOf(month); input = { type, from: r.from, to: r.to }; }
      else input = { type, ...(from.trim() ? { from: from.trim() } : {}), ...(to.trim() ? { to: to.trim() } : {}) };
      if (warehouseCode.trim()) input.warehouseCode = warehouseCode.trim().toUpperCase();
      if (materialCode.trim()) input.materialCode = materialCode.trim().toUpperCase();
      const res = await postAiReport(input);
      setResult(res); setKeyword('');
      setAppliedLabel(`${res.period.from} → ${res.period.to}`);
    } catch (e: any) {
      const s = e?.response?.status; const c = e?.response?.data?.code;
      if (s === 403 && c === 'AI_DISABLED') setError('Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.');
      else if (s === 429) setError('Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.');
      else if (s === 403) setError(e?.response?.data?.message ?? 'Bạn không có quyền xem dữ liệu này (cần stock:view và outbound:view).');
      else if (s === 400) setError(e?.response?.data?.message ?? 'Kỳ báo cáo không hợp lệ.');
      else setError(e?.response?.data?.message ?? 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.');
    } finally { setLoading(false); }
  };

  const submitLow = async () => {
    setLoading(true); setError(null);
    try {
      const res = await postAiLowStock({
        ...(from.trim() ? { from: from.trim() } : {}),
        ...(to.trim() ? { to: to.trim() } : {}),
        ...(warehouseCode.trim() ? { warehouseCode: warehouseCode.trim().toUpperCase() } : {}),
        ...(materialCode.trim() ? { materialCode: materialCode.trim().toUpperCase() } : {}),
      });
      setLow(res); setKeyword('');
      setAppliedLabel(`Ngưỡng BA · ${res.period.from ?? 'đầu'} → ${res.period.to} · ${res.monthsObserved} tháng quan sát`);
    } catch (e: any) { setError(e?.response?.data?.message ?? 'Không tổng hợp được gợi ý nhập kho.'); }
    finally { setLoading(false); }
  };

  const submitReuse = async () => {
    setLoading(true); setError(null);
    try {
      const res = await postAiReusable({
        ...(warehouseCode.trim() ? { warehouseCode: warehouseCode.trim().toUpperCase() } : {}),
        ...(materialCode.trim() ? { materialCode: materialCode.trim().toUpperCase() } : {}),
      });
      setReuse(res); setKeyword('');
      try {
        const a = await postAiAuditSearch({ entity: 'goods_issue_note' });
        setAudits(a.items ?? []);
      } catch { setAudits([]); }
    } catch (e: any) { setError(e?.response?.data?.message ?? 'Không tổng hợp được gợi ý xuất kho.'); }
    finally { setLoading(false); }
  };

  const submit = () => {
    if (tab === 'period') void submitPeriod();
    else if (tab === 'lowstock') void submitLow();
    else void submitReuse();
  };

  const periodTable = result && !result.refused && result.tables.length > 0 ? result.tables[0] : null;
  const lowTable = low && !low.refused && low.tables.length > 0 ? low.tables[0] : null;
  const reuseTable = reuse && !reuse.refused && reuse.tables.length > 0 ? reuse.tables[0] : null;
  const activeTable = tab === 'period' ? periodTable : tab === 'lowstock' ? lowTable : reuseTable;

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    const q = keyword.trim().toLowerCase();
    if (!q) return activeTable.rows;
    return activeTable.rows.filter((r) => r.join(' ').toLowerCase().includes(q));
  }, [activeTable, keyword]);

  const togglePick = (code: string) => {
    setPicked((prev) => { const n = new Set(prev); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  };

  return (
    <main className="rpt-liquid-page" style={{ background: '#f3f7fb', padding: '24px 20px', minHeight: '100vh', boxSizing: 'border-box', fontFamily: 'Arial, sans-serif', color: '#102c4a' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
        <div className="rpt-head-glass">
          <div className="rpt-note" style={{ fontSize: 12, color: MUTED }}>Báo cáo / Mela AI beta</div>
          <h1 className="rpt-title" style={{ margin: '4px 0 7px' }}>Báo cáo Mela AI beta nhập xuất tồn</h1>
          <p className="rpt-subtitle" style={{ color: MUTED, margin: 0 }}>Số liệu do backend tính từ kho thật, AI chỉ diễn giải. Không bịa số. Tồn cuối = Tồn đầu + Nhập − Xuất.</p>
        </div>
        <button type="button" className="rpt-btn rpt-btn-primary" onClick={submit} disabled={loading || (tab === 'period' && invalidPeriod)}
          style={{ ...buttonStyle, background: BLUE, borderColor: BLUE, color: '#fff', opacity: loading ? 0.5 : 1 }}>
          {loading ? 'Đang tổng hợp…' : tab === 'period' ? 'Tổng hợp báo cáo' : tab === 'lowstock' ? 'Tổng hợp gợi ý nhập' : 'Tổng hợp gợi ý xuất'}
        </button>
      </header>

      <nav aria-label="Loại báo cáo" className="rpt-glass rpt-tabs" style={{ ...boxStyle, display: 'flex', flexWrap: 'wrap', marginBottom: 12 }}>
        <Link to={ROUTES.reports} className="rpt-tab" style={{ textDecoration: 'none' }}>Báo cáo nhập – xuất – tồn</Link>
        <span aria-current="page" className="rpt-tab rpt-tab-active">Báo cáo Mela AI beta nhập xuất tồn</span>
      </nav>

      <div className="rpt-glass rpt-tabs" style={{ ...boxStyle, display: 'flex', flexWrap: 'wrap', marginBottom: 12 }} role="tablist" aria-label="Tab báo cáo AI">
        {([{ v: 'period', l: '1. Nhập xuất tồn' }, { v: 'lowstock', l: '2. Gợi ý nhập kho (ngưỡng BA)' }, { v: 'reusable', l: '3. Gợi ý xuất kho (thu hồi)' }] as { v: MainTab; l: string }[]).map((t) => (
          <button key={t.v} role="tab" aria-selected={tab === t.v} onClick={() => { setTab(t.v); setError(null); }} className={tab === t.v ? 'rpt-tab rpt-tab-active' : 'rpt-tab'}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>{t.l}</button>
        ))}
      </div>

      <section className="rpt-glass" style={{ ...boxStyle, padding: 16, marginBottom: 12 }} aria-label="Bộ lọc báo cáo AI">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, alignItems: 'end' }}>
          {tab === 'period' && (
            <label style={labelStyle}>Kỳ báo cáo
              <select value={type} onChange={(e) => switchType(e.target.value as AiReportType)} style={{ ...inputStyle, marginTop: 6 }}>
                {TYPES.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}
              </select>
            </label>
          )}
          {tab === 'period' && type === 'monthly' && (
            <label style={labelStyle}>Tháng
              <input type="month" value={month} onChange={(e) => { setMonth(e.target.value); const r = monthRangeOf(e.target.value); if (r.from) { setFrom(r.from); setTo(r.to); } }} style={{ ...inputStyle, marginTop: 6 }} />
            </label>
          )}
          <label style={labelStyle}>Từ ngày
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
          </label>
          <label style={labelStyle}>Đến ngày
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
          </label>
          <label style={labelStyle}>Kho (ví dụ KCTY)
            <input value={warehouseCode} onChange={(e) => setWarehouseCode(e.target.value)} placeholder="KCTY" style={{ ...inputStyle, marginTop: 6 }} />
          </label>
          <label style={labelStyle}>Mã vật tư
            <input value={materialCode} onChange={(e) => setMaterialCode(e.target.value)} placeholder="LED-P3-01" style={{ ...inputStyle, marginTop: 6 }} />
          </label>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 15, paddingTop: 12, borderTop: `1px solid ${BORDER}` }}>
          <span className="rpt-note" style={{ color: MUTED }}>{appliedLabel || `Mặc định: ${defaultWeek.from} → ${defaultWeek.to} · Tất cả kho`}</span>
          <span className="rpt-note" style={{ color: MUTED }}>{tab === 'lowstock' ? 'Công thức BA: Xuất TB/tháng = Tổng xuất / số tháng quan sát; Ngưỡng = MAX(1, CEIL(TB × tháng dự phòng)).' : 'Cần quyền stock:view + outbound:view để đọc số liệu kỳ.'}</span>
        </div>
        {tab === 'period' && invalidPeriod && (<p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>Kỳ báo cáo chưa hợp lệ. Với tuỳ chỉnh, Từ ngày phải có, Đến ngày phải có và Từ ≤ Đến.</p>)}
      </section>

      {error && (<p role="alert" className="rpt-note" style={{ background: '#fff1f2', color: '#b91c1c', padding: 12, borderRadius: 12 }}>{error}</p>)}
      {loading && (<section role="status" className="rpt-glass rpt-note" style={{ ...boxStyle, padding: 28 }}>Đang tổng hợp số liệu kho thật và chờ Mela AI beta diễn giải…</section>)}

      {!loading && tab === 'period' && result && !result.refused && (
        <>
          <section className="rpt-glass" style={{ ...boxStyle, padding: 16, marginBottom: 12 }} aria-label="Diễn giải AI">
            <strong style={{ fontSize: 16 }}>Diễn giải của Mela AI beta</strong>
            <p className="rpt-note" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{result.summary}</p>
            {result.highlights.length > 0 && (<ul className="rpt-note" style={{ marginTop: 8, paddingLeft: 18 }}>{result.highlights.map((h, i) => (<li key={i}>{h}</li>))}</ul>)}
            <p style={{ color: MUTED, fontSize: 12.5, marginTop: 8 }}>Kết quả do AI soạn, hãy đối chiếu số liệu bảng dưới. Kỳ {result.period.from}..{result.period.to} ({result.period.type}).</p>
          </section>
          <section className="rpt-glass" style={{ ...boxStyle, overflow: 'hidden' }} aria-label="Bảng số liệu AI">
            <div style={{ padding: '14px 15px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div><strong style={{ fontSize: 16 }}>{periodTable ? periodTable.title : 'Bảng nhập xuất tồn'}</strong>
                <div style={{ fontSize: 12.5, color: MUTED, marginTop: 5 }}>Tồn cuối = Tồn đầu + Nhập − Xuất · Tối đa 20 dòng đầu</div></div>
              <input type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm kho hoặc mã vật tư…" aria-label="Tìm trong bảng AI" style={{ ...inputStyle, maxWidth: 285 }} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse' }}>
                <thead><tr>{(periodTable ? periodTable.columns : ['Kho', 'Mã VT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối']).map((c) => (<th key={c} scope="col" style={{ padding: '13px 11px', background: '#f5f8fc', borderBottom: `1px solid ${BORDER}`, color: '#597895', textAlign: 'left', fontSize: 11 }}>{c.toUpperCase()}</th>))}</tr></thead>
                <tbody>
                  {filteredRows.map((r, ri) => (<tr key={ri}>{r.map((cell, ci) => (<td key={ci} style={{ padding: '12px 11px', borderBottom: '1px solid #e9eef5', color: '#355575', fontSize: 12 }}>{cell}</td>))}</tr>))}
                  {(!periodTable || filteredRows.length === 0) && (<tr><td colSpan={6} style={{ padding: 35, textAlign: 'center', color: MUTED }}>Đã kiểm tra số liệu kho thật nhưng kỳ này chưa có số liệu phù hợp. Thử nới kỳ, bỏ lọc kho/mã.</td></tr>)}
                </tbody>
              </table>
            </div>
            <footer style={{ padding: '13px 15px', borderTop: `1px solid ${BORDER}`, color: MUTED, fontSize: 11 }}>{filteredRows.length}/{periodTable ? periodTable.rows.length : 0} dòng hiển thị · Kỳ {result.period.from}..{result.period.to}</footer>
          </section>
        </>
      )}

      {!loading && tab === 'lowstock' && low && !low.refused && (
        <>
          <section className="rpt-glass" style={{ ...boxStyle, padding: 16, marginBottom: 12 }}>
            <strong style={{ fontSize: 16 }}>Gợi ý nhập kho theo ngưỡng BA (A–H)</strong>
            <p className="rpt-note" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{low.summary}</p>
            {low.highlights.length > 0 && (<ul className="rpt-note" style={{ marginTop: 8, paddingLeft: 18 }}>{low.highlights.map((h, i) => (<li key={i}>{h}</li>))}</ul>)}
            <p style={{ color: MUTED, fontSize: 12.5, marginTop: 8 }}>Nguồn: backend tính từ inventories / inventory_transactions · {appliedLabel} · Tình trạng: HẾT HÀNG / Dưới ngưỡng / Sắp chạm ngưỡng / An toàn / Không xuất trong kỳ – theo dõi / Thiếu số liệu – cần bổ sung / Thu hồi – theo dõi tồn.</p>
          </section>
          <section className="rpt-glass" style={{ ...boxStyle, overflow: 'hidden' }}>
            <div style={{ padding: '14px 15px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div><strong style={{ fontSize: 16 }}>{lowTable ? lowTable.title : 'Bảng cảnh báo tồn thấp'}</strong>
                <div style={{ fontSize: 12.5, color: MUTED, marginTop: 5 }}>Đỏ = Dưới ngưỡng / HẾT HÀNG cần nhập · Vàng = Sắp chạm ngưỡng cần theo dõi</div></div>
              <input type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm kho hoặc mã vật tư…" style={{ ...inputStyle, maxWidth: 285 }} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 1000, borderCollapse: 'collapse' }}>
                <thead><tr>{(lowTable ? lowTable.columns : ['Kho', 'Mã VT', 'Tồn', 'Ngày kiểm', 'TB xuất/tháng', 'Nhóm', 'Ngưỡng', 'Thiếu', 'Tình trạng']).map((c) => (<th key={c} scope="col" style={{ padding: '13px 11px', background: '#f5f8fc', borderBottom: `1px solid ${BORDER}`, color: '#597895', textAlign: 'left', fontSize: 11 }}>{c.toUpperCase()}</th>))}</tr></thead>
                <tbody>
                  {filteredRows.map((r, ri) => {
                    const st = r[r.length - 1] ?? '';
                    const bg = st.includes('Dưới ngưỡng') || st.includes('HẾT') ? '#fef2f2' : st.includes('Sắp chạm') ? '#fffbeb' : undefined;
                    return (<tr key={ri} style={bg ? { background: bg } : undefined}>{r.map((cell, ci) => (<td key={ci} style={{ padding: '12px 11px', borderBottom: '1px solid #e9eef5', color: ci === r.length - 1 && (st.includes('Dưới') || st.includes('HẾT')) ? '#b91c1c' : '#355575', fontSize: 12, fontWeight: ci === r.length - 1 ? 700 : 400 }}>{cell === '' ? '—' : cell}</td>))}</tr>);
                  })}
                  {(!lowTable || filteredRows.length === 0) && (<tr><td colSpan={(lowTable ? lowTable.columns : []).length || 9} style={{ padding: 35, textAlign: 'center', color: MUTED }}>Đã kiểm tra kho thật: không có mã dưới ngưỡng trong kỳ này.</td></tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {!loading && tab === 'reusable' && reuse && !reuse.refused && (
        <>
          <section className="rpt-glass" style={{ ...boxStyle, padding: 16, marginBottom: 12 }}>
            <strong style={{ fontSize: 16 }}>Gợi ý xuất kho: vật tư thu hồi tái sử dụng</strong>
            <p className="rpt-note" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{reuse.summary}</p>
            {reuse.highlights.length > 0 && (<ul className="rpt-note" style={{ marginTop: 8, paddingLeft: 18 }}>{reuse.highlights.map((h, i) => (<li key={i}>{h}</li>))}</ul>)}
            <p style={{ color: MUTED, fontSize: 12.5, marginTop: 8 }}>AI không tự tạo phiếu xuất. Tick chọn mã rồi mang sang phiếu xuất nháp. Đã chọn {picked.size} mã{picked.size > 0 ? `: ${[...picked].join(', ')}` : ''}.</p>
          </section>
          <section className="rpt-glass" style={{ ...boxStyle, overflow: 'hidden', marginBottom: 12 }}>
            <div style={{ padding: '14px 15px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div><strong style={{ fontSize: 16 }}>{reuseTable ? reuseTable.title : 'Bảng thu hồi tái sử dụng'}</strong>
                <div style={{ fontSize: 12.5, color: MUTED, marginTop: 5 }}>Chỉ hiện kho thu hồi còn tồn &gt; 0, ưu tiên đã đạt QC</div></div>
              <input type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm mã thu hồi…" style={{ ...inputStyle, maxWidth: 285 }} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse' }}>
                <thead><tr><th scope="col" style={{ padding: '13px 11px', background: '#f5f8fc', borderBottom: `1px solid ${BORDER}`, fontSize: 11 }}>CHỌN</th>{(reuseTable ? reuseTable.columns : ['Kho', 'Mã VT', 'Tên', 'SL', 'Tình trạng', 'Ghi chú']).map((c) => (<th key={c} scope="col" style={{ padding: '13px 11px', background: '#f5f8fc', borderBottom: `1px solid ${BORDER}`, color: '#597895', textAlign: 'left', fontSize: 11 }}>{c.toUpperCase()}</th>))}</tr></thead>
                <tbody>
                  {filteredRows.map((r, ri) => {
                    const code = r[1] ?? r[0] ?? String(ri);
                    return (<tr key={ri}><td style={{ padding: '12px 11px', borderBottom: '1px solid #e9eef5', textAlign: 'center' }}><input type="checkbox" checked={picked.has(code)} onChange={() => togglePick(code)} aria-label={`Chọn ${code}`} /></td>{r.map((cell, ci) => (<td key={ci} style={{ padding: '12px 11px', borderBottom: '1px solid #e9eef5', color: '#355575', fontSize: 12 }}>{cell}</td>))}</tr>);
                  })}
                  {(!reuseTable || filteredRows.length === 0) && (<tr><td colSpan={7} style={{ padding: 35, textAlign: 'center', color: MUTED }}>Đã kiểm tra kho thu hồi thật: hiện chưa có vật tư đủ điều kiện tái sử dụng.</td></tr>)}
                </tbody>
              </table>
            </div>
          </section>
          <section className="rpt-glass" style={{ ...boxStyle, padding: 16 }}>
            <strong style={{ fontSize: 16 }}>Nhật ký hoạt động tạo lệnh (audit-log thật)</strong>
            <p style={{ color: MUTED, fontSize: 12.5 }}>Hiện {audits.length} dòng gần nhất từ bảng audit_logs (thay mock cũ). Nguồn: tool search_audit.</p>
            {audits.length > 0 ? (
              <ul className="rpt-note" style={{ paddingLeft: 18 }}>{audits.slice(0, 10).map((a) => (<li key={a.id}>{a.createdAt} · {a.action} · {a.entity ?? ''} {a.entityId ?? ''}</li>))}</ul>
            ) : (<p style={{ color: MUTED, fontSize: 12.5 }}>Chưa có nhật ký. Khi phiếu nhập/xuất được duyệt, backend cần ghi vào audit_logs để Mela tra cứu được ai đã tạo lệnh nào.</p>)}
          </section>
        </>
      )}

      {!loading && !result && !low && !reuse && !error && (
        <section className="rpt-glass rpt-note" style={{ ...boxStyle, padding: 22, color: MUTED }}>
          Chọn tab, kỳ, kho, mã vật tư rồi bấm <b>Tổng hợp</b>. Hệ thống đọc số liệu kho thật trước, sau đó Mela AI beta mới diễn giải. Công thức ngưỡng giữ đúng file BA: {fmtN(8.77)} tháng quan sát.
        </section>
      )}
    </main>
  );
}
