import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { getMaterial, getTransactions, getVariance, type InventoryMaterial } from './inventoryData';
import { fetchStockReports, fetchStockCard, type StockCardApiRow, type StockReportApiRow } from '../stock-report/stockReportApi';
import { fetchMaterials } from '../material-catalog/catalogApi';
import { fetchStocktakes } from '../stocktake/stocktakeApi';
import { useAuth } from '../auth/AuthContext';
import { Badge, DataTable, PageHeader, SearchBox } from './components';

type DetailTab = 'info' | 'lots' | 'history' | 'projects';

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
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
  countedByKey: Map<string, number>,
  code: string,
): (InventoryMaterial & { warehouses: string[] }) | null {
  const filtered = rows.filter((r) => r.materialCode === code);
  if (!filtered.length) return null;
  let opening = 0;
  let inbound = 0;
  let outbound = 0;
  let closing = 0;
  let countedSum = 0;
  let countedAny = false;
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
    const c = countedByKey.get(`${row.warehouseCode}::${row.materialCode}`);
    if (c !== undefined && c !== null && Number.isFinite(Number(c))) {
      countedSum += Number(c);
      countedAny = true;
    }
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
    counted: countedAny ? countedSum : null,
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
  const [cardSummary, setCardSummary] = useState({ opening: 0, inbound: 0, outbound: 0, closing: 0 });
  const [categoryByCode, setCategoryByCode] = useState<Map<string, string>>(new Map());
  const [countedByKey, setCountedByKey] = useState<Map<string, number>>(new Map());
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
        const [report, card, materials, stocktakes] = await Promise.all([
          fetchStockReports({ materialCode: decodedCode }),
          fetchStockCard(decodedCode).catch(() => null),
          fetchMaterials().catch(() => []),
          fetchStocktakes(1, 20).catch(() => null),
        ]);
        if (cancelled) return;
        setApiRows(report.items ?? []);
        setApiAsOf(report.asOf ?? card?.asOf ?? '');
        if (card) {
          setCardItems(card.items ?? []);
          setCardSummary({
            opening: Number(card.opening ?? 0),
            inbound: Number(card.inbound ?? 0),
            outbound: Number(card.outbound ?? 0),
            closing: Number(card.closing ?? 0),
          });
        } else {
          setCardItems([]);
        }
        setCategoryByCode(new Map(materials.map((m) => [m.code, m.category])));
        const counted = new Map<string, number>();
        const docs = [...(stocktakes?.items ?? [])].sort((a, b) =>
          (b.stockTakeDate ?? '').localeCompare(a.stockTakeDate ?? ''),
        );
        for (const doc of docs) {
          const warehouseCode = doc.warehouseCode ?? '';
          for (const line of doc.lines ?? []) {
            if (!line.isCounted || line.actualQuantity === null) continue;
            const key = `${warehouseCode}::${line.materialCode}`;
            if (!counted.has(key)) counted.set(key, Number(line.actualQuantity));
          }
        }
        setCountedByKey(counted);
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
    return toLiveDetail(apiRows, categoryByCode, countedByKey, decodedCode);
  }, [useApi, apiRows, categoryByCode, countedByKey, decodedCode]);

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

  if (apiLoading && !isFallback && !material) {
    return (
      <section className="card empty-state">
        <b>Đang tải chi tiết vật tư trực tiếp...</b>
        <span>Mã vật tư “{decodedCode}” đang lấy số đã ghi sổ từ sổ cái.</span>
      </section>
    );
  }

  if (isBusinessError) {
    return (
      <section className="card empty-state">
        <b>Không tải được chi tiết vật tư trực tiếp</b>
        <span>{apiError}</span>
        <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
      </section>
    );
  }

  if (!material) {
    // Live thành công nhưng mã không có phát sinh -> trống thật, không đổ lỗi mẫu 24/09.
    if (useApi) {
      return (
        <section className="card empty-state">
          <b>Chưa có phát sinh đã ghi sổ</b>
          <span>Mã vật tư “{decodedCode}” chưa có dòng nhập – xuất – tồn nào trong sổ cái{apiAsOf ? ` đến ${apiAsOf.slice(0, 10).split('-').reverse().join('/')}` : ''}.</span>
          <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
        </section>
      );
    }
    return (
      <section className="card empty-state">
        <b>Không tìm thấy vật tư</b>
        <span>Mã vật tư “{decodedCode}” chưa có trong dữ liệu kiểm kho ngày 24/09/2026.</span>
        <Link className="btn btn-secondary" to={ROUTES.inventory}>Quay lại danh sách</Link>
      </section>
    );
  }

  const variance = getVariance(material);
  const reconciliation = variance === 0
    ? <Badge tone="green">Khớp sổ sách</Badge>
    : <Badge tone={variance !== null && variance > 0 ? 'blue' : 'red'}>{variance !== null && variance > 0 ? `Thừa +${variance}` : `Thiếu ${variance}`}</Badge>;

  // Đối chiếu tổng thẻ kho (nguồn sự thật) với tổng báo cáo khi live.
  const cardClosing = useApi ? cardSummary.closing : null;
  const reportClosing = material.closing;
  const mismatch = useApi && cardClosing !== null && Number(cardClosing) !== Number(reportClosing);

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb={`Tồn kho / ${material.warehouse} / ${material.code}`}
        title={material.name}
        description={`Mã vật tư: ${material.code} · Nhóm: ${material.category}${useApi ? ` · Dữ liệu trực tiếp đến ${apiAsOf ? apiAsOf.slice(0, 10).split('-').reverse().join('/') : ''}` : ''}`}
        action={
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            {useApi && <span className="journal-mode">Dữ liệu trực tiếp</span>}
            <Link className="btn btn-secondary" to={`${ROUTES.inventoryStockCard}?material=${encodeURIComponent(material.code)}`}>Xem thẻ kho</Link>
          </span>
        }
      />
      {isFallback && (
        <div role="alert" style={{ marginBottom: 12, padding: 12, background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, color: '#92400e', fontSize: 13 }}>
          {`Dữ liệu mẫu: ${apiError}`}
        </div>
      )}
      {mismatch && (
        <div role="alert" style={{ marginBottom: 12, padding: 12, background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, color: '#991b1b', fontSize: 13 }}>
          {`Lệch số liệu: thẻ kho closing=${cardClosing} khác báo cáo closing=${reportClosing}. Đang hiển thị số báo cáo; cần đối soát sổ cái.`}
        </div>
      )}
      <div className="summary-strip">
        <div><span>Tồn đầu</span><b>{useApi && cardItems ? cardSummary.opening : material.opening} <small>{material.unit}</small></b></div>
        <div><span>Tổng nhập / xuất</span><b>{useApi && cardItems ? cardSummary.inbound : material.inbound ?? '—'} / {useApi && cardItems ? cardSummary.outbound : material.outbound ?? '—'} <small>{material.unit}</small></b></div>
        <div><span>Tồn cuối / thực kiểm</span><b>{useApi && cardItems ? cardSummary.closing : material.closing} / {material.counted ?? '—'} <small>{material.unit}</small></b></div>
        <div><span>Đối chiếu</span>{reconciliation}</div>
      </div>
      {(material as { warehouses?: string[] }).warehouses && (material as { warehouses?: string[] }).warehouses!.length > 1 && (
        <div className="inventory-note"><b>Nhiều kho:</b><span>{(material as { warehouses?: string[] }).warehouses!.join(', ')} — số trên là tổng các kho.</span></div>
      )}
      {(material as InventoryMaterial).note && !useApi && <div className="inventory-note"><b>Ghi chú kiểm kho:</b><span>{(material as InventoryMaterial).note}</span></div>}
      <section className="card">
        <div className="tabs" role="tablist" aria-label="Chi tiết vật tư">
          <button type="button" role="tab" aria-selected={activeTab === 'info'} className={activeTab === 'info' ? 'active' : ''} onClick={() => setActiveTab('info')}>Thông tin vật tư</button>
          <button type="button" role="tab" aria-selected={activeTab === 'lots'} className={activeTab === 'lots' ? 'active' : ''} onClick={() => setActiveTab('lots')}>Các lô tồn kho <em>{useApi ? liveLots.length : 0}</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Lịch sử giao dịch <em>{useApi ? (cardItems?.length ?? 0) : sampleTransactions.length}</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'projects'} className={activeTab === 'projects' ? 'active' : ''} onClick={() => setActiveTab('projects')}>Truy vết công trình <em>{projectTransactions.length}</em></button>
        </div>

        {activeTab === 'info' && (
          <div className="detail-info">
            <div><span>Mã vật tư</span><b>{material.code}</b></div>
            <div><span>Nhóm vật tư</span><b>{material.category}</b></div>
            <div><span>Kho</span><b>{material.warehouse}</b></div>
            <div><span>Đơn vị tính</span><b>{material.unit}</b></div>
            <div><span>{useApi ? 'Dữ liệu trực tiếp' : 'Dữ liệu giao dịch mẫu'}</span><b>{useApi ? `${cardItems?.length ?? 0} dòng đã ghi sổ` : `${sampleTransactions.length} dòng`}</b></div>
            <div><span>Trạng thái đối chiếu</span>{reconciliation}</div>
          </div>
        )}

        {activeTab === 'lots' && (
          <>
            <div className="tab-tools">
              <div>
                <div className="card-title">Danh sách lô còn tồn</div>
                <div className="card-subtitle">{useApi ? (liveLots.length ? `${liveLots.length} lô có phát sinh đã ghi sổ` : 'Mã này chưa có lô đã ghi sổ') : 'Chưa quản lý lô'}</div>
              </div>
              <SearchBox value={query} onChange={setQuery} placeholder="Tìm mã lô..." />
            </div>
            <DataTable
              headers={['Mã lô', 'Ngày nhập', 'SL nhập', 'Đã xuất', 'Còn lại', 'Công trình liên quan', 'Trạng thái']}
              rows={
                useApi
                  ? liveLots
                    .filter((r) => !query.trim() || (r.lotCode ?? '').toLowerCase().includes(query.trim().toLowerCase()))
                    .map((r) => {
                      const closing = Number(r.opening ?? 0) + Number(r.inbound ?? 0) - Number(r.outbound ?? 0);
                      return [r.lotCode ?? '—', '—', Number(r.inbound ?? 0), Number(r.outbound ?? 0), <b key={`${r.lotCode}-${r.warehouseCode}`}>{closing}</b>, '—', 'Đã ghi sổ'];
                    })
                  : []
              }
              emptyMessage={query ? 'Không tìm thấy mã lô phù hợp.' : (useApi ? 'Mã này chưa có lô đã ghi sổ.' : 'Chưa quản lý lô.')}
            />
          </>
        )}

        {activeTab === 'history' && (
          <>
            <div className="tab-tools"><div><div className="card-title">Lịch sử nhập – xuất</div><div className="card-subtitle">{useApi ? `Đã ghi sổ đến ${apiAsOf ? apiAsOf.slice(0, 10).split('-').reverse().join('/') : ''}` : 'Dữ liệu mock được chuẩn hóa từ bảng kê nguồn'}</div></div></div>
            <DataTable
              headers={['Ngày', 'Số CT', 'Loại', 'Kho', 'Mã công trình', 'SL nhập', 'SL xuất', 'Diễn giải']}
              rows={historyRows}
              emptyMessage={useApi ? 'Chưa có giao dịch đã ghi sổ của vật tư này.' : 'Chưa có giao dịch mẫu của vật tư này.'}
            />
          </>
        )}

        {activeTab === 'projects' && (
          <>
            <div className="tab-tools"><div><div className="card-title">Công trình đã nhận vật tư</div><div className="card-subtitle">Chỉ hiển thị giao dịch xuất có mã công trình</div></div></div>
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
