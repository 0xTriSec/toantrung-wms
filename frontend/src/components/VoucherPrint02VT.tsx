/**
 * Khung phiếu in dùng chung theo mẫu 02-VT (TT 99/2025/TT-BTC).
 * Dùng cho cả PHIẾU NHẬP KHO và PHIẾU XUẤT KHO — chỉ khác tiêu đề +
 * nhãn hàng/đối tượng. Pure UI, KHÔNG đụng API/BE.
 */

export interface VoucherPrintLine {
  materialName?: string;
  materialCode?: string;
  unit?: string;
  /** Số lượng yêu cầu / trên đơn. */
  quantityOrdered?: number;
  /** Số lượng thực nhập/xuất (kiểm nhận). Mặc định = quantityOrdered. */
  quantityActual?: number;
  unitPrice?: number;
  /** Thành tiền ghi sẵn (ưu tiên nếu có — giữ đúng số liệu phiếu gốc). */
  amount?: number;
}

export interface VoucherPrintProps {
  kind: 'inbound' | 'outbound';
  documentNumber?: string;
  /** ISO YYYY-MM-DD hoặc DD/MM/YYYY. Trống -> tự lấy hôm nay. */
  documentDate?: string;
  /** NCC (nhập) hoặc đối tượng nhận (xuất). */
  partyName?: string;
  warehouse?: string;
  /** Lý do nhập/xuất (diễn giải). */
  reason?: string;
  /** Địa điểm / kho chi tiết. */
  location?: string;
  /** Đơn vị in trên đầu phiếu — mặc định Công Ty Cổ Phần Điện Tử Viễn Thông Toàn Trung. */
  companyName?: string;
  /** Bộ phận — mặc định Kế toán kho. */
  department?: string;
  lines?: VoucherPrintLine[];
  /** Tài khoản lập phiếu — hiển thị ở chân chữ ký "Người lập phiếu". */
  creatorName?: string;
  /** Ngày giờ lập phiếu (createdAt ISO) — hiển thị "Lập lúc ... giờ ...". */
  createdAt?: string;
  /** Chứng từ gốc kèm theo (mặc định lấy reason/diễn giải). */
  attachedDocs?: string;
}

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readThree(n: number): string {
  const tram = Math.floor(n / 100);
  const chuc = Math.floor((n % 100) / 10);
  const donvi = n % 10;
  const parts: string[] = [];
  if (tram > 0) {
    parts.push(`${DIGITS[tram]} trăm`);
    if (chuc === 0 && donvi > 0) parts.push('lẻ');
  }
  if (chuc > 1) {
    parts.push(`${DIGITS[chuc]} mươi`);
    if (donvi === 1) parts.push('mốt');
    else if (donvi === 4) parts.push('tư');
    else if (donvi === 5) parts.push('lăm');
    else if (donvi > 0) parts.push(DIGITS[donvi]);
  } else if (chuc === 1) {
    parts.push('mười');
    if (donvi === 1) parts.push('một');
    else if (donvi === 4) parts.push('bốn');
    else if (donvi === 5) parts.push('lăm');
    else if (donvi > 0) parts.push(DIGITS[donvi]);
  } else if (donvi > 0) {
    parts.push(DIGITS[donvi]);
  }
  return parts.join(' ');
}

/** Đọc số tiền VNĐ thành chữ. 125000 -> "Một trăm hai mươi lăm nghìn đồng". */
export function numberToVietnameseWords(raw: number): string {
  if (!Number.isFinite(raw)) return '';
  const n = Math.round(raw);
  if (n === 0) return 'Không đồng';
  if (n < 0) return `Âm ${numberToVietnameseWords(-n).toLowerCase()}`;
  const groups: number[] = [];
  let rest = n;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const units = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ'];
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (g === 0) continue;
    // Nhóm thấp hơn đọc đủ "không trăm..." khi cụm cao hơn còn tiếp.
    const needFull = i < groups.length - 1 && g < 100;
    let text = readThree(g);
    if (needFull && g < 100) {
      text = g < 10 ? `không trăm lẻ ${DIGITS[g]}` : `không trăm ${text}`;
    }
    words.push(`${text}${units[i] ?? ''}`);
  }
  const sentence = words.join(' ').replace(/\s+/g, ' ').trim();
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} đồng`;
}

function parseDocDate(input?: string): { d: string; m: string; y: string; display: string } {
  const now = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  const fallback = {
    d: pad(now.getDate()),
    m: pad(now.getMonth() + 1),
    y: String(now.getFullYear()),
    display: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
  };
  if (!input?.trim()) return fallback;
  const s = input.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const [, y, mo, d] = m;
    return { d: pad(Number(d)), m: pad(Number(mo)), y, display: `${pad(Number(d))}/${pad(Number(mo))}/${y}` };
  }
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) {
    const [, d, mo, y] = m;
    return { d: pad(Number(d)), m: pad(Number(mo)), y, display: `${pad(Number(d))}/${pad(Number(mo))}/${y}` };
  }
  return fallback;
}

const money = (v: number | undefined): string =>
  typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('vi-VN') : '—';

/** Mặc định in trên đầu phiếu 02-VT (đồng bộ mọi phân hệ). */
const DEFAULT_COMPANY = 'Công Ty Cổ Phần Điện Tử Viễn Thông Toàn Trung';
const DEFAULT_DEPARTMENT = 'Kế toán kho';
/** Địa điểm mặc định cho kho KCTY. */
const DEFAULT_KCTY_LOCATION = '31 số 18, Phú Thọ Hòa, Hồ Chí Minh (CTCPĐTVT Toàn Trung)';

function resolveLocation(warehouse?: string, location?: string): string {
  const loc = location?.trim();
  if (loc) return loc;
  if ((warehouse ?? '').trim().toUpperCase() === 'KCTY') return DEFAULT_KCTY_LOCATION;
  return '';
}

export default function VoucherPrint02VT(props: VoucherPrintProps) {
  const {
    kind,
    documentNumber,
    documentDate,
    partyName,
    warehouse,
    reason,
    location,
    companyName,
    department,
    lines = [],
    creatorName,
    createdAt,
    attachedDocs,
  } = props;
  const isInbound = kind === 'inbound';
  const title = isInbound ? 'PHIẾU NHẬP KHO' : 'PHIẾU XUẤT KHO';
  // Ngày chứng từ (tự lấy hôm nay nếu trống) + ngày giờ lập phiếu tự động.
  const date = parseDocDate(documentDate || createdAt);
  const createdLabel = (() => {
    if (!createdAt?.trim()) return '';
    const t = new Date(createdAt);
    if (Number.isNaN(t.getTime())) return '';
    const pad = (v: number) => String(v).padStart(2, '0');
    return `${pad(t.getDate())}/${pad(t.getMonth() + 1)}/${t.getFullYear()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  })();
  const rows = lines.map((l) => {
    const ordered = Number(l.quantityOrdered ?? 0);
    const actual = Number.isFinite(Number(l.quantityActual)) ? Number(l.quantityActual) : ordered;
    const explicitAmount = Number(l.amount);
    const hasExplicitAmount = Number.isFinite(explicitAmount) && explicitAmount > 0;
    let price = Number(l.unitPrice ?? 0);
    // Nhật ký API không trả đơn giá: suy ngược đơn giá từ thành tiền để
    // cột Đơn giá / Thành tiền không hiện "—" lệch hàng khi đã có số liệu.
    if ((!Number.isFinite(price) || price <= 0) && hasExplicitAmount && actual) {
      price = explicitAmount / actual;
    }
    if (!Number.isFinite(price)) price = 0;
    const amount = hasExplicitAmount ? explicitAmount : actual * price;
    return { ...l, ordered, actual, price, amount };
  });
  const total = rows.reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const companyLabel = (companyName ?? '').trim() || DEFAULT_COMPANY;
  const departmentLabel = (department ?? '').trim() || DEFAULT_DEPARTMENT;
  const locationLabel = resolveLocation(warehouse, location);
  const totalWords = rows.length === 0 ? '' : numberToVietnameseWords(total);

  return (
    <div className="voucher-02vt" style={{ fontFamily: "'Times New Roman', Times, serif", color: '#111', background: '#fff', width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
      <style>{`
        .voucher-02vt { width: 100%; maxWidth: 100%; boxSizing: border-box; }
        .voucher-02vt .vt-scroll { margin-top: 8px; overflow-x: auto; }
        .voucher-02vt table.vt-grid { border-collapse: collapse; width: 100%; max-width: 100%; min-width: 880px; table-layout: fixed; }
        .voucher-02vt table.vt-grid th, .voucher-02vt table.vt-grid td { border: 1px solid #111; padding: 6px 8px; font-size: 12.5px; line-height: 1.4; vertical-align: middle; text-align: center; box-sizing: border-box; font-variant-numeric: tabular-nums; }
        .voucher-02vt table.vt-grid th { font-size: 12px; font-weight: 700; white-space: normal; word-break: break-word; overflow-wrap: break-word; }
        .voucher-02vt table.vt-grid td { word-break: break-word; overflow-wrap: break-word; }
        .voucher-02vt table.vt-grid th.wrap { white-space: normal; }
        .voucher-02vt table.vt-grid td.wrap { white-space: normal; text-align: left; }
        .voucher-02vt table.vt-grid .col-stt { width: 52px; white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; }
        .voucher-02vt table.vt-grid .col-code { white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; }
        .voucher-02vt table.vt-grid .col-unit { white-space: normal !important; word-break: break-word !important; overflow-wrap: break-word !important; }
        .voucher-02vt table.vt-grid th.col-qty, .voucher-02vt table.vt-grid td.col-qty,
        .voucher-02vt table.vt-grid th.col-price, .voucher-02vt table.vt-grid td.col-price,
        .voucher-02vt table.vt-grid th.col-amount, .voucher-02vt table.vt-grid td.col-amount { white-space: nowrap !important; word-break: normal !important; overflow-wrap: normal !important; text-align: right !important; font-variant-numeric: tabular-nums !important; }
        .voucher-02vt table.vt-grid th.col-qty, .voucher-02vt table.vt-grid th.col-price, .voucher-02vt table.vt-grid th.col-amount { text-align: center !important; }
        @media print {
          body * { visibility: hidden; }
          .voucher-02vt, .voucher-02vt * { visibility: visible; }
          .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
          .voucher-02vt table.vt-grid { min-width: 0; }
          .voucher-02vt table.vt-grid th, .voucher-02vt table.vt-grid td { font-size: 13.5px; padding: 6px 8px; }
          .voucher-no-print { display: none !important; }
        }
      `}</style>

      {/* Dòng đơn vị + mẫu số */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', fontSize: 12.5, lineHeight: 1.5 }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <div>Đơn vị: <strong>{companyLabel}</strong></div>
          <div>Bộ phận: <strong>{departmentLabel}</strong></div>
        </div>
        <div style={{ textAlign: 'center', fontSize: 11.5, maxWidth: 260, flex: '0 1 240px' }}>
          <div style={{ fontWeight: 700 }}>Mẫu số: 02 - VT</div>
          <div style={{ fontStyle: 'italic' }}>(Ban hành theo TT số 99/2025/TT-BTC<br />ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)</div>
        </div>
      </div>

      {/* Tiêu đề linh động nhập/xuất */}
      <div style={{ textAlign: 'center', margin: '10px 0 4px' }}>
        <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 0.5 }}>{title}</div>
        <div style={{ fontStyle: 'italic', fontSize: 13, marginTop: 2 }}>
          Ngày {date.d} tháng {date.m} năm {date.y}
        </div>
        {createdLabel && (
          <div style={{ fontSize: 11.5, marginTop: 2 }}>Ngày giờ lập: {createdLabel}</div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: 12.5, marginBottom: 4 }}>
        <div style={{ textAlign: 'left' }}>
          <div style={{ overflowWrap: 'anywhere' }}>Số: <strong>{documentNumber || '........................'}</strong></div>
          <div>Nợ: .....................</div>
          <div>Có: .....................</div>
        </div>
      </div>

      {/* Thông tin chung — tự đổ từ phiếu đã lập */}
      <div style={{ fontSize: 12.5, lineHeight: 1.7, overflowWrap: 'anywhere' }}>
        <div>
          - Họ tên người {isInbound ? 'giao hàng' : 'nhận hàng'}: <strong>{partyName || '............................................................'}</strong>
          {' '}Địa chỉ (bộ phận): .........................................................................................
        </div>
        <div>- Lý do {isInbound ? 'nhập' : 'xuất'} kho: {reason || '............................................................................................'}</div>
        <div>
          - {isInbound ? 'Nhập tại' : 'Xuất tại'} kho: <strong>{warehouse || '..........................................'}</strong>
          {' '}Địa điểm: <strong>{locationLabel || '............................................................'}</strong>
        </div>
      </div>

      {/* Bảng vật tư theo mẫu */}
      <div className="vt-scroll" style={{ marginTop: 8, overflowX: 'auto' }}>
        <table className="vt-grid">
        <colgroup>
          <col style={{ width: 52 }} />
          <col />
          <col style={{ width: 90 }} />
          <col style={{ width: 96 }} />
          <col style={{ width: 90 }} />
          <col style={{ width: 90 }} />
          <col style={{ width: 110 }} />
          <col style={{ width: 140 }} />
        </colgroup>
        <thead>
          <tr style={{ textAlign: 'center', fontWeight: 700 }}>
            <th rowSpan={2} className="col-stt">STT</th>
            <th rowSpan={2} className="wrap col-name">Tên, nhãn hiệu, quy cách, phẩm chất vật tư, dụng cụ, sản phẩm, hàng hoá</th>
            <th rowSpan={2} className="col-code">Mã số</th>
            <th rowSpan={2} className="col-unit">Đơn vị<br />tính</th>
            <th colSpan={2}>Số lượng</th>
            <th rowSpan={2} className="col-price">Đơn giá</th>
            <th rowSpan={2} className="col-amount">Thành tiền</th>
          </tr>
          <tr style={{ textAlign: 'center', fontWeight: 700 }}>
            <th className="col-qty">Yêu cầu</th>
            <th className="col-qty">{isInbound ? 'Thực nhập' : 'Thực xuất'}</th>
          </tr>
          <tr style={{ textAlign: 'center', fontSize: 11.5 }}>
            <td>A</td><td>B</td><td>C</td><td>D</td><td>1</td><td>2</td><td>3</td><td>4</td>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={8} style={{ textAlign: 'center', padding: 16 }}>Phiếu chưa có vật tư</td></tr>
          )}
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="col-stt" style={{ textAlign: 'center', verticalAlign: 'middle' }}>{i + 1}</td>
              <td className="wrap" style={{ verticalAlign: 'middle' }}>{r.materialName || r.materialCode || '—'}</td>
              <td className="col-code" style={{ textAlign: 'center', verticalAlign: 'middle' }}>{r.materialCode || '—'}</td>
              <td className="col-unit" style={{ textAlign: 'center', verticalAlign: 'middle' }}>{r.unit || '—'}</td>
              <td className="col-qty" style={{ textAlign: 'right', verticalAlign: 'middle', fontVariantNumeric: 'tabular-nums' }}>{r.ordered ? r.ordered.toLocaleString('vi-VN') : '—'}</td>
              <td className="col-qty" style={{ textAlign: 'right', verticalAlign: 'middle', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{r.actual ? r.actual.toLocaleString('vi-VN') : '—'}</td>
              <td className="col-price" style={{ textAlign: 'right', verticalAlign: 'middle', fontVariantNumeric: 'tabular-nums' }}>{r.price ? money(r.price) : '—'}</td>
              <td className="col-amount" style={{ textAlign: 'right', verticalAlign: 'middle', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{r.amount ? r.amount.toLocaleString('vi-VN') : '—'}</td>
            </tr>
          ))}
          {/* Dòng cộng giữ form mẫu */}
          <tr style={{ fontWeight: 700 }}>
            <td colSpan={4} style={{ textAlign: 'center', verticalAlign: 'middle' }}>Cộng</td>
            <td className="col-qty" style={{ textAlign: 'center', verticalAlign: 'middle' }}>x</td>
            <td className="col-qty" style={{ textAlign: 'center', verticalAlign: 'middle' }}>x</td>
            <td className="col-price" style={{ textAlign: 'center', verticalAlign: 'middle' }}>x</td>
            <td className="col-amount" style={{ textAlign: 'right', verticalAlign: 'middle', fontVariantNumeric: 'tabular-nums' }}>{total ? total.toLocaleString('vi-VN') : ''}</td>
          </tr>
        </tbody>
        </table>
      </div>

      <div style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 6 }}>
        <div>- Tổng số tiền (viết bằng chữ): <strong><em>{totalWords || '............................................................'}</em></strong></div>
        <div>- Số chứng từ gốc kèm theo: {attachedDocs || reason || '....................................................................'}</div>
      </div>

      <div style={{ textAlign: 'right', fontStyle: 'italic', fontSize: 12.5, marginTop: 4 }}>
        Ngày {date.d} tháng {date.m} năm {date.y}
      </div>

      {/* Chữ ký — Người lập = tài khoản lập phiếu */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', textAlign: 'center', fontSize: 12, marginTop: 4, gap: 6 }}>
        {[
          { role: 'Người lập phiếu', name: creatorName },
          { role: isInbound ? 'Người giao hàng' : 'Người nhận hàng' },
          { role: 'Kế toán trưởng', sub: '(Hoặc bộ phận có nhu cầu nhập/xuất)' },
          { role: 'Giám đốc' },
        ].map((s) => (
          <div key={s.role} style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>{s.role}</div>
            {s.sub && <div style={{ fontSize: 10, fontStyle: 'italic' }}>{s.sub}</div>}
            <div style={{ height: 48 }} />
            <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{s.name || ''}</div>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 10.5, fontStyle: 'italic', marginTop: 8 }}>
        Ghi chú: Tùy theo đặc điểm hoạt động sản xuất kinh doanh và yêu cầu quản lý của đơn vị mình, doanh nghiệp
        được xây dựng, thiết kế biểu mẫu chứng từ kế toán phù hợp.
      </div>
    </div>
  );
}
