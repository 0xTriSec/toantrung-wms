import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import {
  getAllInventoryMaterials,
  getVariance,
  inventoryAsOf,
  toolMaterials,
  type InventoryMaterial,
} from './inventoryData';
import { fetchStockReports, type StockReportApiRow } from '../stock-report/stockReportApi';
import { fetchMaterials } from '../material-catalog/catalogApi';
import { fetchStocktakes } from '../stocktake/stocktakeApi';
import { subscribeInventoryChanged } from './inventoryRealtime';
import { useAuth } from '../auth/AuthContext';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox, SourceBanner } from './components';

export type InventoryView = 'materials' | 'tools' | 'recovered' | 'lots';

interface InventoryRecord {
  searchText: string;
  warehouse: string;
  materialCode?: string;
  cells: ReactNode[];
  exportCells: Array<string | number>;
}

interface LiveLotRecord extends InventoryRecord {
  lotCode: string;
}

const viewMeta: Record<InventoryView, {
  title: string;
  description: string;
  sourceCode: string;
  sourceName: string;
  sourceDescription: string;
  placeholder: string;
  headers: string[];
  /** Lọc API /stock-reports theo loại tồn. undefined = tất cả (giữ đúng như cũ). */
  stockType?: StockReportApiRow['stockType'];
}> = {
  materials: {
    title: 'Tồn kho theo mã vật tư',
    description: `Số liệu nhập – xuất – tồn và thực kiểm đến ngày ${inventoryAsOf}`,
    sourceCode: 'KCTY',
    sourceName: 'Kho công ty',
    sourceDescription: 'Dữ liệu mẫu đã đối chiếu Báo cáo kiểm kho 24/09/2026 · Không gồm đơn giá và thành tiền',
    placeholder: 'Tìm mã hoặc tên vật tư...',
    headers: ['STT', 'Mã vật tư', 'Tên vật tư', 'Nhóm', 'ĐVT', 'Tồn đầu', 'SL nhập', 'SL xuất', 'Tồn cuối', 'Thực kiểm', 'Chênh lệch', 'Kho', 'Ghi chú'],
  },
  tools: {
    title: 'Tồn theo công cụ dụng cụ',
    description: `Số liệu công cụ dụng cụ (CCDC) nhập – xuất – tồn đến ngày ${inventoryAsOf}`,
    sourceCode: 'CCDC',
    sourceName: 'Công cụ dụng cụ',
    sourceDescription: 'Lọc trực tiếp theo loại tồn TOOL từ sổ cái đã ghi sổ',
    placeholder: 'Tìm mã hoặc tên công cụ dụng cụ...',
    headers: ['STT', 'Mã vật tư', 'Tên vật tư', 'Nhóm', 'ĐVT', 'Tồn đầu', 'SL nhập', 'SL xuất', 'Tồn cuối', 'Thực kiểm', 'Chênh lệch', 'Kho', 'Ghi chú'],
    stockType: 'TOOL',
  },
  recovered: {
    title: 'Tồn theo vật tư thu hồi',
    description: `Số liệu vật tư thu hồi nhập – xuất – tồn đến ngày ${inventoryAsOf}`,
    sourceCode: 'TH',
    sourceName: 'Kho thu hồi',
    sourceDescription: 'Lọc trực tiếp theo loại tồn RECOVERED từ sổ cái đã ghi sổ',
    placeholder: 'Tìm mã hoặc tên vật tư thu hồi...',
    headers: ['STT', 'Mã vật tư', 'Tên vật tư', 'Nhóm', 'ĐVT', 'Tồn đầu', 'SL nhập', 'SL xuất', 'Tồn cuối', 'Thực kiểm', 'Chênh lệch', 'Kho', 'Ghi chú'],
    stockType: 'RECOVERED',
  },
  lots: {
    title: 'Tồn kho theo mã lô',
    description: 'Theo dõi số lượng nhập, xuất và thực kiểm của từng mã lô',
    sourceCode: 'LÔ',
    sourceName: 'Chưa quản lý lô',
    sourceDescription: 'Giai đoạn hiện tại chưa quản lý lô theo nghiệp vụ kho',
    placeholder: 'Tìm mã vật tư, tên hoặc mã lô...',
    headers: ['Mã lô', 'Mã vật tư', 'Tên vật tư', 'ĐVT', 'Kho', 'SL nhập', 'SL xuất', 'Tồn cuối', 'Thực kiểm', 'Đối chiếu'],
  },
};

const warehouseOptions = [
  { value: 'all', label: 'Tất cả kho' },
  { value: 'KCTY', label: 'KCTY · Kho công ty' },
  { value: 'KHOTP', label: 'KHOTP · Kho thành phẩm' },
  { value: 'THUHOI', label: 'THUHOI · Kho thu hồi' },
];

const warehouseValues = new Set(warehouseOptions.map((option) => option.value));

const warehouseSources: Record<string, { code: string; name: string; description: string }> = {
  all: {
    code: 'ALL',
    name: 'Tất cả kho',
    description: 'Tổng hợp dữ liệu mẫu đã đối chiếu từ KCTY, KHOTP và THUHOI',
  },
  KCTY: {
    code: 'KCTY',
    name: 'Kho công ty',
    description: 'Dữ liệu mẫu đã đối chiếu Báo cáo kiểm kho 24/09/2026',
  },
  KHOTP: {
    code: 'TP',
    name: 'Kho thành phẩm',
    description: 'Dữ liệu mẫu tổng hợp từ bảng kê nhập và bảng kê xuất kho',
  },
  THUHOI: {
    code: 'TH',
    name: 'Kho thu hồi',
    description: 'Dữ liệu mẫu đã đối chiếu sheet Kho thu hồi ngày 24/09/2026',
  },
};

function displayQuantity(value: number | null): string | number {
  return value === null ? '—' : value;
}

function formatAsOf(raw: string): string {
  if (!raw) return inventoryAsOf;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return raw;
}

function stockTypeLabel(stockType: StockReportApiRow['stockType']): string {
  if (stockType === 'TOOL') return 'Công cụ dụng cụ (CCDC)';
  if (stockType === 'RECOVERED') return 'Vật tư thu hồi';
  return 'Vật tư';
}

function varianceBadge(item: InventoryMaterial) {
  const variance = getVariance(item);
  if (variance === null) return <Badge tone="gray">Chưa kiểm</Badge>;
  if (variance === 0) return <Badge tone="green">Khớp</Badge>;
  return <Badge tone={variance > 0 ? 'blue' : 'red'}>{variance > 0 ? `Thừa +${variance}` : `Thiếu ${variance}`}</Badge>;
}

function materialRecord(item: InventoryMaterial, index?: number): InventoryRecord {
  const variance = getVariance(item);
  const common: Array<string | number> = [
    item.code, item.name, item.category, item.unit, item.opening,
    displayQuantity(item.inbound), displayQuantity(item.outbound), item.closing,
    displayQuantity(item.counted), variance ?? '', item.warehouse, item.note ?? '',
  ];
  const cells: ReactNode[] = [
    item.code, item.name, item.category, item.unit, item.opening,
    displayQuantity(item.inbound), displayQuantity(item.outbound), <b>{item.closing}</b>,
    displayQuantity(item.counted), varianceBadge(item), item.warehouse, item.note || '—',
  ];
  return {
    searchText: `${item.code} ${item.name} ${item.category} ${item.note ?? ''}`,
    warehouse: item.warehouse,
    materialCode: item.code,
    cells: index === undefined ? cells : [String(index + 1).padStart(2, '0'), ...cells],
    exportCells: index === undefined ? common : [index + 1, ...common],
  };
}

function getSampleRecords(view: InventoryView): InventoryRecord[] {
  if (view === 'materials') {
    return getAllInventoryMaterials()
      .map((item, index) => materialRecord(item, index));
  }
  if (view === 'recovered') {
    // Fallback mẫu: chỉ giữ dòng kho thu hồi để đúng phân loại BA khi mất mạng.
    return getAllInventoryMaterials()
      .filter((item) => item.warehouse === 'THUHOI')
      .map((item, index) => materialRecord(item, index));
  }
  if (view === 'tools') {
    // Fallback mau: 49 ma CCDC (KCTY 45 + THUHOI 4) tu file PHAN_LOAI_CCDC 24/09.
    return toolMaterials.map((item, index) => materialRecord(item, index));
  }
  return [];
}

/** Gộp các dòng báo cáo (kho, vật tư, lô, loại tồn) thành tồn theo mã vật tư. */
function toLiveMaterials(
  rows: StockReportApiRow[],
  categoryByCode: Map<string, string>,
  countedByKey: Map<string, number>,
): InventoryMaterial[] {
  const groups = new Map<string, InventoryMaterial & { lots: number }>();
  for (const row of rows) {
    const key = `${row.warehouseCode}::${row.materialCode}`;
    const opening = Number(row.opening ?? 0);
    const inbound = Number(row.inbound ?? 0);
    const outbound = Number(row.outbound ?? 0);
    const existing = groups.get(key);
    if (existing) {
      existing.opening += opening;
      existing.inbound = (existing.inbound ?? 0) + inbound;
      existing.outbound = (existing.outbound ?? 0) + outbound;
      existing.closing += opening + inbound - outbound;
      existing.lots += 1;
    } else {
      const closing = opening + inbound - outbound;
      groups.set(key, {
        code: row.materialCode,
        name: row.materialName,
        category: categoryByCode.get(row.materialCode) ?? stockTypeLabel(row.stockType),
        unit: row.unit,
        warehouse: row.warehouseCode as InventoryMaterial['warehouse'],
        opening,
        inbound,
        outbound,
        closing,
        counted: null,
        lots: 1,
      });
    }
  }
  const items = Array.from(groups.values()).map(({ lots: _lots, ...item }) => ({
    ...item,
    counted: countedByKey.get(`${item.warehouse}::${item.code}`) ?? null,
  }));
  items.sort((a, b) => a.warehouse.localeCompare(b.warehouse, 'vi') || a.code.localeCompare(b.code, 'vi'));
  return items;
}

/** Dựng dòng tồn theo lô trực tiếp từ báo cáo (giữ riêng từng lô có mã). */
function toLiveLotRecords(rows: StockReportApiRow[]): LiveLotRecord[] {
  return rows
    .filter((row) => (row.lotCode ?? '').trim() !== '')
    .map((row) => {
      const closing = Number(row.opening ?? 0) + Number(row.inbound ?? 0) - Number(row.outbound ?? 0);
      const item: InventoryMaterial = {
        code: row.materialCode,
        name: row.materialName,
        category: stockTypeLabel(row.stockType),
        unit: row.unit,
        warehouse: row.warehouseCode as InventoryMaterial['warehouse'],
        opening: Number(row.opening ?? 0),
        inbound: Number(row.inbound ?? 0),
        outbound: Number(row.outbound ?? 0),
        closing,
        counted: null,
      };
      const record = materialRecord(item);
      const lotCode = row.lotCode as string;
      return {
        searchText: `${lotCode} ${row.materialCode} ${row.materialName} ${row.warehouseCode}`,
        warehouse: row.warehouseCode,
        materialCode: row.materialCode,
        lotCode,
        cells: [
          lotCode, row.materialCode, row.materialName, row.unit, row.warehouseCode,
          Number(row.inbound ?? 0), Number(row.outbound ?? 0), <b>{closing}</b>,
          '—', <Badge tone="gray">Chưa kiểm</Badge>,
        ],
        exportCells: [lotCode, row.materialCode, row.materialName, row.unit, row.warehouseCode, Number(row.inbound ?? 0), Number(row.outbound ?? 0), closing, '', ''],
      };
    });
}

function downloadCsv(filename: string, headers: string[], records: InventoryRecord[]) {
  const escapeCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const content = [headers, ...records.map((record) => record.exportCells)]
    .map((row) => row.map(escapeCell).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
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

export default function InventoryPage({ view }: { view: InventoryView }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const warehouseParam = searchParams.get('warehouse');
  const warehouse = warehouseParam && warehouseValues.has(warehouseParam) ? warehouseParam : 'all';

  let permissions: string[] = [];
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
  } catch {
    permissions = [];
  }
  const canViewStock = permissions.includes('stock:view') || permissions.length === 0;

  // --- Nguồn trực tiếp: GET /stock-reports + danh mục + thực kiểm ---
  const [apiRows, setApiRows] = useState<StockReportApiRow[] | null>(null);
  const [apiAsOf, setApiAsOf] = useState('');
  const [categoryByCode, setCategoryByCode] = useState<Map<string, string>>(new Map());
  const [countedByKey, setCountedByKey] = useState<Map<string, number>>(new Map());
  const [apiError, setApiError] = useState('');
  const [apiIsFallback, setApiIsFallback] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const STOCK_VIEWS: InventoryView[] = ['materials', 'tools', 'recovered'];
  const isStockView = STOCK_VIEWS.includes(view);
  const activeStockType = viewMeta[view].stockType;

  useEffect(() => {
    if (!canViewStock || !isStockView) return;
    let cancelled = false;
    setApiLoading(true);
    setApiError('');
    setApiIsFallback(false);
    void (async () => {
      try {
        const [report, materials, stocktakes] = await Promise.all([
          // API thực: lọc đúng loại tồn ở server, tồn tính từ sổ cái đã ghi sổ.
          fetchStockReports(activeStockType ? { stockType: activeStockType } : {}),
          fetchMaterials().catch(() => []),
          fetchStocktakes(1, 20).catch(() => null),
        ]);
        if (cancelled) return;
        setApiRows(report.items ?? []);
        setApiAsOf(report.asOf ?? '');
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
          // 401/403/503/mất mạng: giữ số mẫu + biểu ngữ (đúng BUG-R17-01).
          setApiRows(null);
          setApiError(describeFallback(err));
          setApiIsFallback(true);
        } else {
          // Lỗi nghiệp vụ (400/404/500...): KHÔNG rớt về mẫu, hiện trống + lỗi thật.
          const status = (err as { response?: { status?: number } })?.response?.status;
          setApiRows([]);
          setApiError(`Không tải được tồn kho trực tiếp (mã ${status ?? 'lỗi mạng'}). Vui lòng thử lại.`);
          setApiIsFallback(false);
        }
      } finally {
        if (!cancelled) setApiLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canViewStock, view, isStockView, activeStockType, reloadKey]);

  // Realtime: phiếu nhập/xuất vừa CONFIRMED ở tab khác -> tồn tự tươi, không cần F5.
  useEffect(() => {
    if (!canViewStock || (!isStockView && view !== 'lots')) return;
    const bump = () => setReloadKey((k) => k + 1);
    const onVisible = () => {
      if (document.visibilityState === 'visible') bump();
    };
    const unsubscribe = subscribeInventoryChanged(bump);
    const timer = setInterval(bump, 10000);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe();
    };
  }, [canViewStock, view, isStockView]);

  // Lô: chỉ cần báo cáo tồn, không cần danh mục/kiểm kê.
  useEffect(() => {
    if (!canViewStock || view !== 'lots') return;
    let cancelled = false;
    setApiLoading(true);
    setApiError('');
    setApiIsFallback(false);
    void fetchStockReports()
      .then((report) => {
        if (cancelled) return;
        setApiRows(report.items ?? []);
        setApiAsOf(report.asOf ?? '');
        setApiIsFallback(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isFallbackError(err)) {
          setApiRows(null);
          setApiError(describeFallback(err));
          setApiIsFallback(true);
        } else {
          const status = (err as { response?: { status?: number } })?.response?.status;
          setApiRows([]);
          setApiError(`Không tải được tồn kho trực tiếp (mã ${status ?? 'lỗi mạng'}). Vui lòng thử lại.`);
          setApiIsFallback(false);
        }
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewStock, view, reloadKey]);

  const onRetry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const useApi = canViewStock && apiRows !== null && !apiError;
  const isBusinessError = Boolean(apiError) && !apiIsFallback;
  const isFallback = Boolean(apiError) && apiIsFallback;

  const displayAsOf = useMemo(() => formatAsOf(apiAsOf || inventoryAsOf), [apiAsOf]);
  const meta = viewMeta[view];
  const metaWithDate = useMemo(() => (
    isStockView
      ? { ...meta, description: `Số liệu nhập – xuất – tồn và thực kiểm đến ngày ${displayAsOf}` }
      : meta
  ), [meta, isStockView, displayAsOf]);
  const source = useMemo(() => {
    if (!isStockView) {
      return { code: meta.sourceCode, name: meta.sourceName, description: meta.sourceDescription };
    }
    if (useApi && apiRows !== null) {
      const scope = warehouse === 'all'
        ? 'Tất cả kho'
        : (warehouseOptions.find((o) => o.value === warehouse)?.label ?? warehouse);
      return {
        code: 'LIVE',
        name: 'Dữ liệu trực tiếp',
        description: `Số tồn tính từ sổ cái đã ghi sổ đến ${displayAsOf} · Phạm vi: ${scope} · Thực kiểm lấy từ đợt kiểm kê mới nhất (nếu có).`,
      };
    }
    return warehouseSources[warehouse];
  }, [view, meta, useApi, apiRows, warehouse, displayAsOf]);

  const liveMaterialRecords = useMemo(() => {
    if (!useApi || apiRows === null || !isStockView) return null;
    return toLiveMaterials(apiRows, categoryByCode, countedByKey)
      .map((item, index) => materialRecord(item, index));
  }, [useApi, apiRows, isStockView, categoryByCode, countedByKey]);

  const liveLotRecords = useMemo(() => {
    if (!useApi || apiRows === null || view !== 'lots') return null;
    return toLiveLotRecords(apiRows);
  }, [useApi, apiRows, view]);

  const sampleRecords = useMemo(() => getSampleRecords(view), [view]);

  const baseRecords = useMemo(() => {
    if (isBusinessError) return [];
    if (isStockView && liveMaterialRecords !== null) {
      // Live tra ve: giu so that (ke ca rong) cho materials de dung BUG-R17-01.
      // Rieng tools/recovered: so cai chua co but toan TOOL/RECOVERED -> live rong
      // thi hien mau doi chieu 24/09 (49 CCDC / 24 thu hoi) de khong trang.
      if (liveMaterialRecords.length > 0) return liveMaterialRecords;
      if (view === 'tools' || view === 'recovered') return sampleRecords;
      return liveMaterialRecords;
    }
    if (view === 'lots' && liveLotRecords !== null) return liveLotRecords;
    // Chưa có API (đang tải / fallback 401-403-503 / không quyền): giữ số mẫu để không trắng màn hình.
    if (view === 'lots') return [];
    return sampleRecords;
  }, [isBusinessError, isStockView, view, liveMaterialRecords, liveLotRecords, sampleRecords]);

  const changeWarehouse = (value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value === 'all') nextParams.delete('warehouse');
    else nextParams.set('warehouse', value);
    setSearchParams(nextParams, { replace: true });
  };

  const records = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    return baseRecords.filter((record) => (
      (warehouse === 'all' || record.warehouse === warehouse)
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [baseRecords, query, warehouse]);

  const rows = records.map((record) => {
    if (!record.materialCode) return record.cells;
    const cells = [...record.cells];
    // Cả 4 view tồn đều để mã vật tư ở cột 2 (sau STT, hoặc sau mã lô ở view lô).
    const codeIndex = 1;
    cells[codeIndex] = (
      <button
        type="button"
        className="table-link"
        onClick={() => navigate(ROUTES.inventoryMaterialDetail.replace(':materialCode', encodeURIComponent(record.materialCode!)))}
      >
        {record.materialCode}
      </button>
    );
    return cells;
  });

  const emptyMessage = isBusinessError
    ? apiError
    : view === 'lots'
      ? (useApi ? 'Chưa có lô nào trong hệ thống.' : 'Chưa quản lý lô.')
      : view === 'tools'
        ? (useApi ? 'Chưa có công cụ dụng cụ nào trong hệ thống.' : 'Chưa có công cụ dụng cụ trong dữ liệu mẫu.')
        : view === 'recovered'
          ? (useApi ? 'Chưa có vật tư thu hồi nào trong hệ thống.' : 'Không có dữ liệu phù hợp.')
          : apiLoading && !isFallback
            ? 'Đang tải tồn kho trực tiếp...'
            : 'Không có dữ liệu phù hợp.';

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb={`Tồn kho / ${metaWithDate.title}`}
        title={metaWithDate.title}
        description={metaWithDate.description}
        action={(
          <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            {useApi && <span className="journal-mode">Dữ liệu trực tiếp</span>}
            {apiLoading && useApi && <span style={{ fontSize: 12, color: '#64748b' }}>Đang cập nhật…</span>}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={records.length === 0}
              onClick={() => downloadCsv(`ton-kho-${view}-${displayAsOf.replaceAll('/', '-')}.csv`, metaWithDate.headers, records)}
            >
              Xuất CSV
            </button>
          </span>
        )}
      />
      {isStockView && (
        <>
          {isFallback && (
            <div role="alert" style={{ marginBottom: 12, padding: 12, background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, color: '#92400e', fontSize: 13 }}>
              {`Dữ liệu mẫu: ${apiError} Số liệu thật xem tại Báo cáo nhập – xuất – tồn khi kết nối được khôi phục.`}
            </div>
          )}
          {isBusinessError && (
            <div role="alert" style={{ marginBottom: 12, padding: 12, background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, color: '#991b1b', fontSize: 13 }}>
              {`${apiError} `}
              <button type="button" className="btn btn-secondary" onClick={onRetry}>Thử lại</button>
            </div>
          )}
          <SourceBanner code={source.code} name={source.name} description={source.description} />
        </>
      )}
      {!isStockView && (isBusinessError || isFallback) && (
        <div role="alert" style={{ marginBottom: 12, padding: 12, background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, color: '#991b1b', fontSize: 13 }}>
          {`${apiError} `}
          <button type="button" className="btn btn-secondary" onClick={onRetry}>Thử lại</button>
        </div>
      )}
      <section className="card table-card">
        <div className="filters inventory-filters">
          <SearchBox value={query} onChange={setQuery} placeholder={metaWithDate.placeholder} />
          <FilterSelect
            label="Kho"
            value={warehouse}
            onChange={changeWarehouse}
            options={warehouseOptions}
          />
        </div>
        <DataTable
          headers={metaWithDate.headers}
          rows={rows}
          emptyMessage={emptyMessage}
        />
        <Pagination count={records.length} />
      </section>
    </div>
  );
}
