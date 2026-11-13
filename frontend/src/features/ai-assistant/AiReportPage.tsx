import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { postAiReport } from './aiService';
import type { AiReportInput, AiReportResponse, AiReportType } from './ai.types';

const TYPES: { value: AiReportType; label: string }[] = [
  { value: 'daily', label: 'Ngày' },
  { value: 'weekly', label: 'Tuần' },
  { value: 'monthly', label: 'Tháng' },
  { value: 'custom', label: 'Tuỳ chỉnh' },
];

const BLUE = '#0756a6';
const BORDER = '#dbe5ef';
const MUTED = '#64748b';

const boxStyle: React.CSSProperties = {
  background: '#fff',
  border: `1px solid ${BORDER}`,
  borderRadius: 8,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  minHeight: 40,
  border: `1px solid ${BORDER}`,
  borderRadius: 6,
  background: '#fff',
  color: '#294869',
  fontSize: 12,
  boxSizing: 'border-box',
};

const buttonStyle: React.CSSProperties = {
  padding: '10px 16px',
  minHeight: 40,
  border: `1px solid ${BORDER}`,
  borderRadius: 6,
  background: '#fff',
  color: BLUE,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 600,
  color: '#54718f',
};

const thStyle: React.CSSProperties = {
  padding: '13px 11px',
  background: '#f5f8fc',
  borderBottom: `1px solid ${BORDER}`,
  color: '#597895',
  textAlign: 'left',
  whiteSpace: 'nowrap',
  fontSize: 11,
};

const tdStyle: React.CSSProperties = {
  padding: '12px 11px',
  borderBottom: '1px solid #e9eef5',
  color: '#355575',
  fontSize: 12,
};

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function todayVn(): string {
  return toVnDate(new Date());
}

function weekRangeOf(anchor: string): { from: string; to: string } {
  const d = new Date(`${anchor}T00:00:00+07:00`);
  const dow = (d.getUTCDay() + 1) % 7;
  const back = (dow + 6) % 7;
  const monday = new Date(d.getTime() - back * 86400000);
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

const num = (v: string): number => {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const formatNumber = (value: number) => value.toLocaleString('vi-VN');

export default function AiReportPage() {
  const today = useMemo(() => todayVn(), []);
  const defaultWeek = useMemo(() => weekRangeOf(today), [today]);
  const defaultMonth = useMemo(() => monthRangeOf(today.slice(0, 7)), [today]);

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
  const [appliedLabel, setAppliedLabel] = useState('');

  const switchType = (next: AiReportType) => {
    setType(next);
    setError(null);
    if (next === 'daily') {
      setFrom(today);
      setTo(today);
    } else if (next === 'weekly') {
      setFrom(defaultWeek.from);
      setTo(defaultWeek.to);
    } else if (next === 'monthly') {
      setFrom(defaultMonth.from);
      setTo(defaultMonth.to);
    } else {
      setFrom('');
      setTo('');
    }
  };

  const invalidPeriod =
    type === 'custom'
      ? !from || !to || from > to
      : type === 'daily'
        ? !from
        : !from || !to || from > to;

  const submit = async () => {
    if (invalidPeriod) {
      setError(
        type === 'custom'
          ? 'Báo cáo tuỳ chỉnh cần chọn đủ Từ ngày và Đến ngày (YYYY-MM-DD), Từ phải <= Đến.'
          : 'Kỳ báo cáo chưa hợp lệ. Kiểm tra lại Từ ngày / Đến ngày.',
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let input: AiReportInput;
      if (type === 'daily') {
        input = { type, from: from || today };
      } else if (type === 'monthly' && month && (!from || !to)) {
        const r = monthRangeOf(month);
        input = { type, from: r.from, to: r.to };
      } else {
        input = {
          type,
          ...(from.trim() ? { from: from.trim() } : {}),
          ...(to.trim() ? { to: to.trim() } : {}),
        };
      }
      if (warehouseCode.trim()) input.warehouseCode = warehouseCode.trim().toUpperCase();
      if (materialCode.trim()) input.materialCode = materialCode.trim().toUpperCase();
      const res = await postAiReport(input);
      setResult(res);
      setKeyword('');
      setAppliedLabel(
        `${res.period.from} → ${res.period.to} · ${warehouseCode.trim() ? `Kho ${warehouseCode.trim().toUpperCase()}` : 'Tất cả kho'}${materialCode.trim() ? ` · Mã ${materialCode.trim().toUpperCase()}` : ''}`,
      );
    } catch (e: any) {
      const status = e?.response?.status;
      const code = e?.response?.data?.code;
      if (status === 403 && code === 'AI_DISABLED') setError('Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.');
      else if (status === 429) setError('Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.');
      else if (status === 403) setError(e?.response?.data?.message ?? 'Bạn không có quyền xem dữ liệu này (cần stock:view và outbound:view).');
      else if (status === 400) setError(e?.response?.data?.message ?? 'Kỳ báo cáo không hợp lệ. Kiểm tra lại ngày.');
      else setError(e?.response?.data?.message ?? 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  const table = result && !result.refused && result.tables.length > 0 ? result.tables[0] : null;
  const colIndex = (name: string): number => {
    if (!table) return -1;
    const lower = table.columns.map((c) => c.toLowerCase());
    if (name === 'warehouse') return lower.findIndex((c) => c.includes('kho'));
    if (name === 'code') return lower.findIndex((c) => c.includes('mã'));
    if (name === 'opening') return lower.findIndex((c) => c.includes('đầu'));
    if (name === 'inbound') return lower.findIndex((c) => c.includes('nhập'));
    if (name === 'outbound') return lower.findIndex((c) => c.includes('xuất'));
    if (name === 'closing') return lower.findIndex((c) => c.includes('cuối'));
    return -1;
  };
  const idx = {
    warehouse: colIndex('warehouse'),
    code: colIndex('code'),
    opening: colIndex('opening'),
    inbound: colIndex('inbound'),
    outbound: colIndex('outbound'),
    closing: colIndex('closing'),
  };

  const filteredRows = useMemo(() => {
    if (!table) return [];
    const q = keyword.trim().toLowerCase();
    if (!q) return table.rows;
    return table.rows.filter((r) => r.join(' ').toLowerCase().includes(q));
  }, [table, keyword]);

  const stats = useMemo(() => {
    if (!table) return { lines: 0, inbound: 0, outbound: 0, negative: 0 };
    let inbound = 0;
    let outbound = 0;
    let negative = 0;
    for (const r of table.rows) {
      if (idx.inbound >= 0) inbound += num(r[idx.inbound]);
      if (idx.outbound >= 0) outbound += num(r[idx.outbound]);
      if (idx.closing >= 0 && num(r[idx.closing]) < 0) negative += 1;
    }
    return { lines: table.rows.length, inbound, outbound, negative };
  }, [table]);

  const numberCell = (value: number): React.CSSProperties => ({
    ...tdStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    color: value < 0 ? '#b91c1c' : '#355575',
  });

  return (
    <main
      style={{
        background: '#f3f7fb',
        padding: '24px 20px',
        minHeight: '100vh',
        boxSizing: 'border-box',
        fontFamily: 'Arial, sans-serif',
        color: '#102c4a',
      }}
    >
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          marginBottom: 18,
        }}
      >
        <div>
          <div style={{ fontSize: 12, color: MUTED }}>Báo cáo / Mela AI beta</div>
          <h1 style={{ fontSize: 24, margin: '4px 0 7px' }}>Báo cáo Mela AI beta nhập xuất tồn</h1>
          <p style={{ color: MUTED, fontSize: 12, margin: 0 }}>
            Số liệu do backend tính từ kho thật, AI chỉ diễn giải. Không bịa số. Tồn cuối = Tồn đầu + Nhập − Xuất.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={loading || invalidPeriod}
          style={{
            ...buttonStyle,
            background: BLUE,
            borderColor: BLUE,
            color: '#fff',
            opacity: loading || invalidPeriod ? 0.5 : 1,
          }}
        >
          {loading ? 'Đang tổng hợp…' : 'Tổng hợp báo cáo'}
        </button>
      </header>

      <nav
        aria-label="Loại báo cáo"
        style={{
          ...boxStyle,
          padding: '0 15px',
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 12,
        }}
      >
        <Link
          to={ROUTES.reports}
          style={{
            padding: '14px 10px',
            borderBottom: '3px solid transparent',
            color: MUTED,
            fontWeight: 500,
            fontSize: 12,
            textDecoration: 'none',
          }}
        >
          Báo cáo nhập – xuất – tồn
        </Link>
        <span
          aria-current="page"
          style={{
            padding: '14px 10px',
            borderBottom: `3px solid ${BLUE}`,
            color: BLUE,
            fontWeight: 700,
            fontSize: 12,
          }}
        >
          Báo cáo Mela AI beta nhập xuất tồn
        </span>
      </nav>

      <section style={{ ...boxStyle, padding: 16, marginBottom: 12 }} aria-label="Bộ lọc báo cáo AI">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <label style={labelStyle}>
            Kỳ báo cáo
            <select value={type} onChange={(e) => switchType(e.target.value as AiReportType)} style={{ ...inputStyle, marginTop: 6 }}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>

          {type === 'daily' && (
            <label style={labelStyle}>
              Ngày (YYYY-MM-DD)
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setTo(e.target.value); }} style={{ ...inputStyle, marginTop: 6 }} />
            </label>
          )}

          {type === 'weekly' && (
            <>
              <label style={labelStyle}>
                Từ ngày
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
              </label>
              <label style={labelStyle}>
                Đến ngày
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
              </label>
            </>
          )}

          {type === 'monthly' && (
            <>
              <label style={labelStyle}>
                Tháng
                <input
                  type="month"
                  value={month}
                  onChange={(e) => {
                    setMonth(e.target.value);
                    const r = monthRangeOf(e.target.value);
                    if (r.from) { setFrom(r.from); setTo(r.to); }
                  }}
                  style={{ ...inputStyle, marginTop: 6 }}
                />
              </label>
              <label style={labelStyle}>
                Từ ngày
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
              </label>
              <label style={labelStyle}>
                Đến ngày
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
              </label>
            </>
          )}

          {type === 'custom' && (
            <>
              <label style={labelStyle}>
                Từ ngày (YYYY-MM-DD)
                <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="2026-11-01" style={{ ...inputStyle, marginTop: 6 }} />
              </label>
              <label style={labelStyle}>
                Đến ngày (YYYY-MM-DD)
                <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="2026-11-30" style={{ ...inputStyle, marginTop: 6 }} />
              </label>
            </>
          )}

          <label style={labelStyle}>
            Kho (ví dụ KCTY, để trống = tất cả)
            <input value={warehouseCode} onChange={(e) => setWarehouseCode(e.target.value)} placeholder="KCTY" style={{ ...inputStyle, marginTop: 6 }} />
          </label>
          <label style={labelStyle}>
            Mã vật tư (ví dụ LED-P3-01)
            <input value={materialCode} onChange={(e) => setMaterialCode(e.target.value)} placeholder="LED-P3-01" style={{ ...inputStyle, marginTop: 6 }} />
          </label>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginTop: 15,
            paddingTop: 12,
            borderTop: `1px solid ${BORDER}`,
          }}
        >
          <span style={{ color: MUTED, fontSize: 11 }}>
            {result ? `Đang xem: ${appliedLabel} · Kỳ ${result.period.type}` : `Mặc định: ${defaultWeek.from} → ${defaultWeek.to} · Tất cả kho`}
          </span>
          <span style={{ color: MUTED, fontSize: 11 }}>
            Cần quyền stock:view + outbound:view để đọc số liệu kỳ.
          </span>
        </div>

        {invalidPeriod && (
          <p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>
            Kỳ báo cáo chưa hợp lệ. Với tuỳ chỉnh, Từ ngày phải có, Đến ngày phải có và Từ ≤ Đến.
          </p>
        )}
      </section>

      {error && (
        <p role="alert" style={{ background: '#fff1f2', color: '#b91c1c', padding: 12, borderRadius: 7 }}>
          {error}
        </p>
      )}

      {loading && (
        <section role="status" style={{ ...boxStyle, padding: 28 }}>
          Đang tổng hợp số liệu kho thật và chờ Mela AI beta diễn giải…
        </section>
      )}

      {!loading && result && result.refused && (
        <section style={{ ...boxStyle, padding: 22 }}>
          <strong>Diễn giải AI:</strong>
          <p style={{ marginTop: 8 }}>{result.summary}</p>
          <p className="ai-disclaimer" style={{ color: MUTED, fontSize: 12 }}>
            Kỳ {result.period.from}..{result.period.to}. Không có bảng số liệu vì bị từ chối hoặc thiếu quyền.
          </p>
        </section>
      )}

      {!loading && result && !result.refused && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 12,
              marginBottom: 12,
            }}
          >
            {[
              { label: 'Dòng (kho × mã)', value: stats.lines, color: BLUE },
              { label: 'Tổng nhập kỳ', value: stats.inbound, color: '#d97706' },
              { label: 'Tổng xuất kỳ', value: stats.outbound, color: '#15803d' },
              { label: 'Dòng tồn cuối âm', value: stats.negative, color: stats.negative > 0 ? '#b91c1c' : '#64748b' },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  ...boxStyle,
                  padding: 16,
                  borderLeft: `4px solid ${item.color}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <span style={{ color: MUTED, fontSize: 12 }}>{item.label}</span>
                <strong style={{ color: '#17385b', fontSize: 20 }}>{formatNumber(item.value)}</strong>
              </div>
            ))}
          </div>

          <section style={{ ...boxStyle, padding: 16, marginBottom: 12 }} aria-label="Diễn giải AI">
            <strong style={{ fontSize: 14 }}>Diễn giải của Mela AI beta</strong>
            <p style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{result.summary}</p>
            {result.highlights.length > 0 && (
              <ul style={{ marginTop: 8, paddingLeft: 18 }}>
                {result.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}
            <p style={{ color: MUTED, fontSize: 12, marginTop: 8 }}>
              Kết quả do AI soạn, hãy đối chiếu số liệu bảng dưới. Kỳ {result.period.from}..{result.period.to} ({result.period.type}).
            </p>
          </section>

          <section style={{ ...boxStyle, overflow: 'hidden' }} aria-label="Bảng số liệu AI">
            <div
              style={{
                padding: '14px 15px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <strong style={{ fontSize: 14 }}>
                  {table ? table.title : 'Bảng nhập xuất tồn'}
                </strong>
                <div style={{ fontSize: 11, color: MUTED, marginTop: 5 }}>
                  Tồn cuối = Tồn đầu + Nhập − Xuất · Lấy tối đa 20 dòng đầu từ backend
                </div>
              </div>
              <input
                type="search"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm kho hoặc mã vật tư…"
                aria-label="Tìm trong bảng AI"
                style={{ ...inputStyle, maxWidth: 285 }}
              />
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {(table ? table.columns : ['Kho', 'Mã VT', 'Tồn đầu', 'Nhập', 'Xuất', 'Tồn cuối']).map((c) => (
                      <th key={c} scope="col" style={thStyle}>{c.toUpperCase()}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((cell, ci) => {
                        const isNumCol = ci === idx.opening || ci === idx.inbound || ci === idx.outbound || ci === idx.closing;
                        if (!isNumCol) return <td key={ci} style={ci === idx.code ? { ...tdStyle, fontWeight: 700 } : tdStyle}>{cell}</td>;
                        const v = num(cell);
                        return (
                          <td
                            key={ci}
                            style={{
                              ...numberCell(v),
                              ...(ci === idx.closing ? { fontWeight: 700, color: v < 0 ? '#b91c1c' : BLUE } : {}),
                            }}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {(!table || filteredRows.length === 0) && (
                    <tr>
                      <td colSpan={6} style={{ padding: 35, textAlign: 'center', color: MUTED }}>
                        Đã kiểm tra số liệu kho thật nhưng kỳ này chưa có số liệu phù hợp. Thử nới kỳ, bỏ lọc kho/mã.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <footer style={{ padding: '13px 15px', borderTop: `1px solid ${BORDER}`, color: MUTED, fontSize: 11 }}>
              {filteredRows.length}/{table ? table.rows.length : 0} dòng hiển thị
              {' · '}
              Kỳ {result.period.from}..{result.period.to}
            </footer>
          </section>
        </>
      )}

      {!loading && !result && !error && (
        <section style={{ ...boxStyle, padding: 22, color: MUTED }}>
          Chọn kỳ, kho, mã vật tư rồi bấm <b>Tổng hợp báo cáo</b>. Hệ thống sẽ đọc số liệu kho thật trước, sau đó Mela AI beta mới diễn giải.
        </section>
      )}
    </main>
  );
}
