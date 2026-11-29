import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { getMaterial, getTransactions, type InventoryMaterial } from './inventoryData';
import { fetchStockReports, fetchStockCard, type StockCardApiRow, type StockReportApiRow } from '../stock-report/stockReportApi';
import { fetchMaterials } from '../material-catalog/catalogApi';
import { fetchStocktakes, type StocktakeDoc } from '../stocktake/stocktakeApi';
import { useAuth } from '../auth/AuthContext';
import { Badge, DataTable, PageHeader, SearchBox } from './components';
import { buildMaterialMetrics, type MaterialMetrics } from './materialMetrics';
import './material-detail-liquid-glass.css';

type DetailTab = 'info' | 'lots' | 'history' | 'projects';

/** Một ô thông tin: mỗi thông tin nằm trong 1 ô riêng biệt, không gộp. */
function InfoCell({
  label,
  value,
  accent = false,
  muted = false,
  hint,
}: {
  label: string;
  value: ReactNode;
  accent?: boolean;
  muted?: boolean;
  hint?: string;
}) {
  const classes = [
    'mdl-info-cell',
    accent ? 'mdl-info-cell--accent' : '',
  ].filter(Boolean).join(' ');
  return (
    <div className={classes}>
      <span className="mdl-info-cell__label">{label}</span>
      <b className={`mdl-info-cell__value${muted ? ' mdl-info-cell__value--muted' : ''}`}>{value}</b>
      {hint ? <span className="mdl-info-cell__hint">{hint}</span> : null}
    </div>
  );
}

/** Một ô chỉ số tổng quan — Tồn đầu / Tổng nhập / ... mỗi cái 1 ô riêng. */
function MetricCell({
  label,
  value,
  unit,
  tone = 'default',
  hint,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: 'default' | 'in' | 'out' | 'balance' | 'counted' | 'variance';
  hint?: string;
}) {
  return (
    <div className={`mdl-metric mdl-metric--${tone}`} data-metric={label}>
      <span className="mdl-metric__label">{label}</span>
      <b className="mdl-metric__value">
        {value}
        {unit ? <small>{unit}</small> : null}
      </b>
      {hint ? <span className="mdl-metric__hint">{hint}</span> : null}
    </div>
  );
}

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
}

function formatDate(iso: string): string {
  if (!iso) return '';
  const [year, month, day] = iso.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : iso.slice(0, 10);
}

/** Đọc số an toàn từ chuỗi Decimal của BE. */
function toNumberSafe(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Chênh lệch thực kiểm so với tồn sổ (mẫu). */
function getVarianceSafe(closing: number, counted: number | null): number | null {
  if (counted === null) return null;
  return counted - closing;
}

function stockTypeLabel(stockType: StockReportApiRow['stockType']): string {
  if (stockType === 'TOOL') return 'Công cụ dụng cụ (CCDC)';
  if (stockType === 'RECOVERED') return 'Vật tư thu hồi';
  return 'Vật tư';
}

function isFallbackError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 401 || status === 403 || status === 503) return true;
  if (status === undefined) return true;
  return false;
}

function describeFallback(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 401) return 'Phiên đăng nhập hết hạn (401) — đang hiển thị dữ liệu mẫu đối chiếu 24/09/2026.';
  if (status === 403) return 'Tài khoản chưa có quyền xem tồn kho (403) — đang hiển thị dữ liệu mẫu đối chiếu 24/09/2026.';
  if (status === 503) return 'Nguồn sổ cái chưa sẵn sàng (503) — đang hiển thị dữ liệu mẫu đối chiếu 24/09/2026.';
  return 'Mất kết nối máy chủ — đang hiển thị dữ liệu mẫu đối chiếu 24/09/2026.';
}

/** Gộp các dòng báo cáo của đúng 1 mã vật tư thành 1 dòng tồn tổng. */
function toLiveDetail(
  rows: StockReportApiRow[],
  categoryByCode: Map<string, string>,
  code: string,
): (InventoryMaterial & { warehouses: string[] }) | null {
  const filtered = rows.filter((r) => r.materialCode === code);
  if (!filtered.length) return null;
  let opening = 0;
  let inbound = 0;
  let outbound = 0;
  let closing = 0;
  const warehouses: string[] = [];
  for (const row of filtered) {
    const o = Number(row.opening ?? 0);
    const i = Number(row.inbound ?? 0);
    const o2 = Number(row.outbound ?? 0);
    opening += o;
    inbound += i;
    outbound += o2;
    closing += o + i - o2;
    if (!warehouses.includes(row.warehouseCode)) warehouses.push(row.warehouseCode);
  }
  const first = filtered[0];
  return {
    code,
    name: first.materialName,
    category: categoryByCode.get(code) ?? stockTypeLabel(first.stockType),
    unit: first.unit,
    warehouse: (warehouses[0] ?? 'KCTY') as InventoryMaterial['warehouse'],
    opening,
    inbound,
    outbound,
    closing,
    counted: null,
    warehouses,
  };
}

function toHistoryRows(items: StockCardApiRow[]): ReactNode[][] {
  const sorted = [...items].sort((a, b) => b.documentDate.localeCompare(a.documentDate));
  return sorted.map((m) => {
    const [y, mo, d] = m.documentDate.slice(0, 10).split('-');
    const date = y && mo && d ? `${d}/${mo}/${y}` : m.documentDate;
    const isIn = m.direction === 'IN';
    return [
      date,
      m.documentNumber,
      <span key={m.id} className={`type ${isIn ? 'in' : 'out'}`}>{isIn ? 'Nhập kho' : 'Xuất kho'}</span>,
      m.warehouseCode,
      m.projectCode || '—',
      isIn ? <b key={`${m.id}-in`} className="positive">+{m.quantity}</b> : '—',
      !isIn ? <b key={`${m.id}-out`} className="negative">−{m.quantity}</b> : '—',
      m.description || `${m.operationType} · ${m.documentNumber}`,
    ];
  });
}

export default function MaterialDetailPage() {
  const { materialCode = '' } = useParams();
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const [query, setQuery] = useState('');
  const decodedCode = decodeURIComponent(materialCode);

  let permissions: string[] = [];
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
  } catch {
    permissions = [];
  }
  const canViewStock = permissions.includes('stock:view') || permissions.length === 0;

  // --- Nguồn trực tiếp ---
  const [apiRows, setApiRows] = useState<StockReportApiRow[] | null>(null);
  const [cardItems, setCardItems] = useState<StockCardApiRow[] | null>(null);
  const [cardSummary, setCardSummary] = useState({
    opening: null as number | null,
    inbound: null as number | null,
    outbound: null as number | null,
    closing: null as number | null,
  });
  const [stocktakes, setStocktakes] = useState<StocktakeDoc[]>([]);
  const [categoryByCode, setCategoryByCode] = useState<Map<string, string>>(new Map());
  const [apiAsOf, setApiAsOf] = useState('');
  const [apiError, setApiError] = useState('');
  const [apiIsFallback, setApiIsFallback] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);

  useEffect(() => {
    if (!canViewStock || !decodedCode) return;
    let cancelled = false;
    setApiLoading(true);
    setApiError('');
    setApiIsFallback(false);
    void (async () => {
      try {
        const [report, card, materials, stocktakeDocs] = await Promise.all([
          fetchStockReports({ materialCode: decodedCode }),
          fetchStockCard(decodedCode).catch(() => null),
          fetchMaterials().catch(() => []),
          fetchStocktakes(1, 100).catch(() => null),
        ]);
        if (cancelled) return;
        setApiRows(report.items ?? []);
        setApiAsOf(report.asOf ?? card?.asOf ?? '');
        if (card) {
          setCardItems(card.items ?? []);
          setCardSummary({
            opening: toNumberSafe(card.opening),
            inbound: toNumberSafe(card.inbound),
            outbound: toNumberSafe(card.outbound),
            closing: toNumberSafe(card.closing),
          });
        } else {
          setCardItems([]);
        }
        setStocktakes(stocktakeDocs?.items ?? []);
        setCategoryByCode(new Map(materials.map((m) => [m.code, m.category])));
        setApiIsFallback(false);
      } catch (err) {
        if (cancelled) return;
        if (isFallbackError(err)) {
          setApiRows(null);
          setCardItems(null);
          setApiError(describeFallback(err));
          setApiIsFallback(true);
        } else {
          const status = (err as { response?: { status?: number } })?.response?.status;
          setApiRows([]);
          setCardItems([]);
          setApiError(`Không tải được chi tiết vật tư trực tiếp (mã ${status ?? 'lỗi mạng'}). Vui lòng thử lại.`);
          setApiIsFallback(false);
        }
      } finally {
        if (!cancelled) setApiLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canViewStock, decodedCode]);

  const useApi = canViewStock && apiRows !== null && cardItems !== null && !apiError;
  const isBusinessError = Boolean(apiError) && !apiIsFallback;
  const isFallback = Boolean(apiError) && apiIsFallback;

  const liveDetail = useMemo(() => {
    if (!useApi || apiRows === null) return null;
    return toLiveDetail(apiRows, categoryByCode, decodedCode);
  }, [useApi, apiRows, categoryByCode, decodedCode]);

  const sampleMaterial = useMemo(() => getMaterial(decodedCode), [decodedCode]);

  // Khi API live thành công mà mã không có phát sinh -> trống thật, KHÔNG rớt mẫu.
  // Khi fallback 401/403/503/mất mạng -> dùng mẫu + banner (đúng BUG-R17-01).
  const material: (InventoryMaterial & { warehouses?: string[] }) | undefined = useMemo(() => {
    if (isBusinessError) return undefined;
    if (useApi) return liveDetail ?? undefined;
    if (isFallback || apiRows === null) return sampleMaterial ?? undefined;
    return sampleMaterial ?? undefined;
  }, [isBusinessError, useApi, liveDetail, isFallback, apiRows, sampleMaterial]);

  const sampleTransactions = useMemo(
    () => (material && !useApi ? [...getTransactions(material.code)].sort((a, b) => toIsoDate(b.date).localeCompare(toIsoDate(a.date))) : []),
    [material, useApi],
  );

  const liveHistoryRows = useMemo(() => (useApi && cardItems ? toHistoryRows(cardItems) : []), [useApi, cardItems]);

  const historyRows: ReactNode[][] = useApi ? liveHistoryRows : sampleTransactions.map((transaction) => [
    transaction.date,
    transaction.voucher,
    <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập kho' : 'Xuất kho'}</span>,
    transaction.warehouse,
    transaction.projectCode || '—',
    transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
    transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
    transaction.description,
  ]);

  const liveLots = useMemo(() => {
    if (!useApi || apiRows === null) return [];
    return apiRows.filter((r) => r.materialCode === decodedCode && (r.lotCode ?? '').trim() !== '');
  }, [useApi, apiRows, decodedCode]);

  const projectTransactions = useMemo(() => {
    if (useApi && cardItems) {
      return cardItems.filter((m) => m.projectCode).map((m) => [
        m.projectCode,
        m.documentNumber,
        m.documentDate.slice(0, 10).split('-').reverse().join('/'),
        m.partnerCode || '—',
        <b className="negative">−{m.quantity}</b>,
        m.description || `${m.operationType} · ${m.documentNumber}`,
      ]);
    }
    if (!material || useApi) return [];
    return sampleTransactions.filter((t) => t.projectCode).map((transaction) => [
      transaction.projectCode,
      transaction.voucher,
      transaction.date,
      transaction.partner || '—',
      <b className="negative">−{transaction.quantity}</b>,
      transaction.description,
    ]);
  }, [useApi, cardItems, material, sampleTransactions]);

  /**
   * 6 CHỈ SỐ — mỗi chỉ số 1 ô riêng biệt.
   * Nguồn live: `buildMaterialMetrics` (thẻ kho + báo cáo + kiểm kê).
   * Nguồn mẫu: dữ liệu mock 24/09 đã chuẩn hóa trong `inventoryData`.
   */
  const metrics: MaterialMetrics = useMemo(() => {
    if (useApi && apiRows !== null && cardItems !== null) {
      return buildMaterialMetrics({
        card: cardSummary,
        reportRows: apiRows,
        cardItems,
        stocktakes,
        materialCode: decodedCode,
      });
    }
    const sample = material;
    return {
      opening: sample?.opening ?? null,
      inbound: sample?.inbound ?? null,
      outbound: sample?.outbound ?? null,
      closing: sample?.closing ?? null,
      counted: sample?.counted ?? null,
      variance: sample ? getVarianceSafe(sample.closing, sample.counted) : null,
      movementCount: sampleTransactions.length,
      warehouses: sample ? ((sample as { warehouses?: string[] }).warehouses ?? [sample.warehouse]) : [],
      countedAsOf: '',
      reportClosing: null,
    };
  }, [useApi, apiRows, cardItems, stocktakes, decodedCode, cardSummary, material, sampleTransactions]);

  if (apiLoading && !isFallback && !material) {
    return (
      <div className="mdl-page">
        <section className="card mdl-glass mdl-empty">
          <b>Đang tải chi tiết vật tư trực tiếp...</b>
          <span>Mã vật tư “{decodedCode}” đang lấy số đã ghi sổ từ sổ cái.</span>
        </section>
      </div>
    );
  }

  if (isBusinessError) {
    return (
      <div className="mdl-page">
        <section className="card mdl-glass mdl-empty">
          <b>Không tải được chi tiết vật tư trực tiếp</b>
          <span>{apiError}</span>
          <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
        </section>
      </div>
    );
  }

  if (!material) {
    // Live thành công nhưng mã không có phát sinh -> trống thật, không đổ lỗi mẫu 24/09.
    if (useApi) {
      return (
        <div className="mdl-page">
          <section className="card mdl-glass mdl-empty">
            <b>Chưa có phát sinh đã ghi sổ</b>
            <span>Mã vật tư “{decodedCode}” chưa có dòng nhập – xuất – tồn nào trong sổ cái{apiAsOf ? ` đến ${formatDate(apiAsOf)}` : ''}.</span>
            <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
          </section>
        </div>
      );
    }
    return (
      <div className="mdl-page">
        <section className="card mdl-glass mdl-empty">
          <b>Không tìm thấy vật tư</b>
          <span>Mã vật tư “{decodedCode}” chưa có trong dữ liệu kiểm kho ngày 24/09/2026.</span>
          <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
        </section>
      </div>
    );
  }

  const variance = metrics.variance;
  const reconciliation = variance === null
    ? <Badge tone="gray">Chưa có thực kiểm</Badge>
    : variance === 0
      ? <Badge tone="green">Khớp sổ sách</Badge>
      : <Badge tone={variance > 0 ? 'blue' : 'red'}>{variance > 0 ? `Thừa +${variance}` : `Thiếu ${variance}`}</Badge>;

  // Đối chiếu chéo: tồn cuối từ THẺ KHO (sổ cái) vs tổng tính từ BÁO CÁO
  // (chi tiết kho/lô). Lệch -> sổ cái và báo cáo không đồng bộ, cần báo người dùng.
  const cardClosing = useApi ? cardSummary.closing : null;
  const reportClosing = useApi ? metrics.reportClosing : null;
  const mismatch = useApi
    && cardClosing !== null
    && reportClosing !== null
    && Number(cardClosing) !== Number(reportClosing);

  const unit = material.unit;
  const fmt = (value: number | null) => (value === null ? '—' : value);

  return (
    <div className="inventory-page mdl-page">
      <PageHeader
        breadcrumb={`Tồn kho / ${material.warehouse} / ${material.code}`}
        title={material.name}
        description={`Mã vật tư: ${material.code} · Nhóm: ${material.category}${useApi ? ` · Dữ liệu trực tiếp đến ${apiAsOf ? formatDate(apiAsOf) : ''}` : ''}`}
        action={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            {useApi && <span className="journal-mode">Dữ liệu trực tiếp</span>}
            <Link className="btn btn-secondary" to={`${ROUTES.inventoryStockCard}?material=${encodeURIComponent(material.code)}`}>Xem thẻ kho</Link>
          </span>
        }
      />
      {isFallback && (
        <div role="alert" className="mdl-alert mdl-alert--warn">
          {`Dữ liệu mẫu: ${apiError}`}
        </div>
      )}
      {mismatch && (
        <div role="alert" className="mdl-alert mdl-alert--error">
          {`Lệch số liệu: thẻ kho closing=${cardClosing} khác báo cáo closing=${reportClosing}. Đang hiển thị số báo cáo; cần đối soát sổ cái.`}
        </div>
      )}

      {/* ===== 6 Ô CHỈ SỐ — MỖI THÔNG TIN 1 Ô RIÊNG ===== */}
      <section className="mdl-metrics" aria-label="Chỉ số tồn kho">
        <MetricCell
          label="Tồn đầu"
          value={fmt(metrics.opening)}
          unit={metrics.opening === null ? undefined : unit}
          tone="default"
          hint="Tồn dư đầu kỳ"
        />
        <MetricCell
          label="Tổng nhập"
          value={fmt(metrics.inbound)}
          unit={metrics.inbound === null ? undefined : unit}
          tone="in"
          hint="Lượng nhập trong kỳ"
        />
        <MetricCell
          label="Tổng xuất"
          value={fmt(metrics.outbound)}
          unit={metrics.outbound === null ? undefined : unit}
          tone="out"
          hint="Lượng xuất trong kỳ"
        />
        <MetricCell
          label="Tồn cuối"
          value={fmt(metrics.closing)}
          unit={metrics.closing === null ? undefined : unit}
          tone="balance"
          hint="Tồn dư cuối kỳ"
        />
        <MetricCell
          label="Thực kiểm"
          value={fmt(metrics.counted)}
          unit={metrics.counted === null ? undefined : unit}
          tone="counted"
          hint={metrics.countedAsOf ? `Kiểm kê ${formatDate(metrics.countedAsOf)}` : 'Chưa có đợt kiểm kê'}
        />
        <MetricCell
          label="Đối chiếu"
          value={variance === null ? '—' : variance > 0 ? `+${variance}` : variance}
          unit={variance === null ? undefined : unit}
          tone={variance === null ? 'default' : variance === 0 ? 'balance' : variance > 0 ? 'in' : 'out'}
          hint={variance === null ? 'Cần thực kiểm để đối chiếu' : variance === 0 ? 'Khớp sổ sách' : variance > 0 ? 'Thừa so với sổ' : 'Thiếu so với sổ'}
        />
      </section>

      {metrics.warehouses.length > 1 && (
        <div className="mdl-note">
          <b>Nhiều kho:</b>
          <span>{metrics.warehouses.join(', ')} — số trên là tổng các kho.</span>
        </div>
      )}
      {(material as InventoryMaterial).note && !useApi && (
        <div className="mdl-note">
          <b>Ghi chú kiểm kho:</b>
          <span>{(material as InventoryMaterial).note}</span>
        </div>
      )}

      <section className="card mdl-glass mdl-panel">
        <div className="tabs" role="tablist" aria-label="Chi tiết vật tư">
          <button type="button" role="tab" aria-selected={activeTab === 'info'} className={activeTab === 'info' ? 'active' : ''} onClick={() => setActiveTab('info')}>Thông tin vật tư</button>
          <button type="button" role="tab" aria-selected={activeTab === 'lots'} className={activeTab === 'lots' ? 'active' : ''} onClick={() => setActiveTab('lots')}>Các lô tồn kho <em>{useApi ? liveLots.length : 0}</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Lịch sử giao dịch <em>{useApi ? (cardItems?.length ?? 0) : sampleTransactions.length}</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'projects'} className={activeTab === 'projects' ? 'active' : ''} onClick={() => setActiveTab('projects')}>Truy vết công trình <em>{projectTransactions.length}</em></button>
        </div>

        {activeTab === 'info' && (
          <>
            <div className="mdl-tab-head">
              <div>
                <div className="mdl-tab-head__title">Thông tin vật tư</div>
                <div className="mdl-tab-head__subtitle">Danh thiếp vật tư và trạng thái đối chiếu tồn kho</div>
              </div>
              <span className="mdl-chip">{useApi ? 'Dữ liệu trực tiếp' : 'Dữ liệu mẫu 24/09/2026'}</span>
            </div>
            <div className="mdl-info-grid">
              <InfoCell label="Mã vật tư" value={material.code} accent />
              <InfoCell label="Tên vật tư" value={material.name} />
              <InfoCell label="Nhóm vật tư" value={material.category} />
              <InfoCell label="Kho" value={metrics.warehouses.length ? metrics.warehouses.join(' · ') : material.warehouse} />
              <InfoCell label="Đơn vị tính" value={unit} />
              <InfoCell
                label="Số dòng đã ghi sổ"
                value={`${metrics.movementCount} dòng`}
                hint={useApi ? `Đến ${apiAsOf ? formatDate(apiAsOf) : '—'}` : undefined}
              />
              <InfoCell label="Trạng thái đối chiếu" value={reconciliation} />
              <InfoCell
                label="Ngày kiểm kê"
                value={metrics.countedAsOf ? formatDate(metrics.countedAsOf) : '—'}
                muted={!metrics.countedAsOf}
              />
            </div>
          </>
        )}

        {activeTab === 'lots' && (
          <>
            <div className="mdl-tab-head">
              <div>
                <div className="mdl-tab-head__title">Các lô tồn kho</div>
                <div className="mdl-tab-head__subtitle">{useApi ? (liveLots.length ? `${liveLots.length} lô có phát sinh đã ghi sổ` : 'Mã này chưa có lô đã ghi sổ') : 'Chưa quản lý lô'}</div>
              </div>
              <SearchBox value={query} onChange={setQuery} placeholder="Tìm mã lô..." />
            </div>
            <DataTable
              headers={['Mã lô', 'Kho', 'Tồn đầu', 'SL nhập', 'Đã xuất', 'Còn lại', 'Công trình liên quan', 'Trạng thái']}
              rows={
                useApi
                  ? liveLots
                    .filter((r) => !query.trim() || (r.lotCode ?? '').toLowerCase().includes(query.trim().toLowerCase()))
                    .map((r) => {
                      const opening = Number(r.opening ?? 0);
                      const inbound = Number(r.inbound ?? 0);
                      const outbound = Number(r.outbound ?? 0);
                      const closing = opening + inbound - outbound;
                      return [
                        r.lotCode ?? '—',
                        r.warehouseCode,
                        opening,
                        inbound,
                        outbound,
                        <b key={`${r.lotCode}-${r.warehouseCode}`} className={closing > 0 ? 'positive' : undefined}>{closing}</b>,
                        '—',
                        <span key={`${r.lotCode}-${r.warehouseCode}-st`} className="mdl-lot-status">Đã ghi sổ</span>,
                      ];
                    })
                  : []
              }
              emptyMessage={query ? 'Không tìm thấy mã lô phù hợp.' : (useApi ? 'Mã này chưa có lô đã ghi sổ.' : 'Chưa quản lý lô.')}
            />
          </>
        )}

        {activeTab === 'history' && (
          <>
            <div className="mdl-tab-head">
              <div>
                <div className="mdl-tab-head__title">Lịch sử giao dịch</div>
                <div className="mdl-tab-head__subtitle">{useApi ? `Đã ghi sổ đến ${apiAsOf ? formatDate(apiAsOf) : ''}` : 'Dữ liệu mock được chuẩn hóa từ bảng kê nguồn'}</div>
              </div>
              <span className="mdl-chip">{useApi ? (cardItems?.length ?? 0) : sampleTransactions.length} dòng</span>
            </div>
            <DataTable
              headers={['Ngày', 'Số CT', 'Loại', 'Kho', 'Mã công trình', 'SL nhập', 'SL xuất', 'Diễn giải']}
              rows={historyRows}
              emptyMessage={useApi ? 'Chưa có giao dịch đã ghi sổ của vật tư này.' : 'Chưa có giao dịch mẫu của vật tư này.'}
            />
          </>
        )}

        {activeTab === 'projects' && (
          <>
            <div className="mdl-tab-head">
              <div>
                <div className="mdl-tab-head__title">Truy vết công trình</div>
                <div className="mdl-tab-head__subtitle">Chỉ hiển thị giao dịch xuất có mã công trình</div>
              </div>
              <span className="mdl-chip">{projectTransactions.length} lượt xuất</span>
            </div>
            <DataTable
              headers={['Mã công trình', 'Số CT', 'Ngày xuất', 'Đối tượng', 'SL xuất', 'Diễn giải']}
              rows={projectTransactions}
              emptyMessage={useApi ? 'Chưa có truy vết công trình đã ghi sổ.' : 'Chưa có thông tin truy vết công trình trong dữ liệu mẫu.'}
            />
          </>
        )}
      </section>
    </div>
  );
}
