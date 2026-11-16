import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { api } from '../../services/api';
import {
  getAllInventoryMaterials,
  getVariance,
  inventoryAsOf,
  type InventoryMaterial,
} from './inventoryData';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox, SourceBanner } from './components';

export type InventoryView = 'materials' | 'lots';

interface InventoryRecord {
  searchText: string;
  warehouse: string;
  materialCode?: string;
  cells: ReactNode[];
  exportCells: Array<string | number>;
}

const viewMeta: Record<InventoryView, {
  title: string;
  description: string;
  sourceCode: string;
  sourceName: string;
  sourceDescription: string;
  placeholder: string;
  headers: string[];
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

function getRecords(view: InventoryView): InventoryRecord[] {
  if (view === 'materials') {
    return getAllInventoryMaterials()
      .map((item, index) => materialRecord(item, index));
  }
  return [];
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

export default function InventoryPage({ view }: { view: InventoryView }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const warehouseParam = searchParams.get('warehouse');
  const warehouse = warehouseParam && warehouseValues.has(warehouseParam) ? warehouseParam : 'all';
  // Ngày hiển thị lấy từ BE (/stock-reports.asOf), fallback về dữ liệu mẫu nếu BE chưa sẵn sàng.
  // Chỉ dùng để hiển thị, không ảnh hưởng filter/phân trang/export.
  const [apiAsOf, setApiAsOf] = useState('');
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await api.get('/stock-reports', { params: { page: 1, pageSize: 1 } });
        const asOf = (res.data as { asOf?: string })?.asOf ?? '';
        if (!cancelled && asOf) setApiAsOf(asOf);
      } catch {
        if (!cancelled) setApiAsOf('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const displayAsOf = useMemo(() => {
    const raw = apiAsOf || inventoryAsOf;
    // BE trả ISO (2026-..) thì đổi sang dd/mm/yyyy, còn mẫu đã là dd/mm/yyyy giữ nguyên.
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const [y, m, d] = raw.slice(0, 10).split('-');
      return `${d}/${m}/${y}`;
    }
    return raw;
  }, [apiAsOf]);
  const meta = viewMeta[view];
  const metaWithDate = useMemo(() => (
    view === 'materials'
      ? { ...meta, description: `Số liệu nhập – xuất – tồn và thực kiểm đến ngày ${displayAsOf}` }
      : meta
  ), [meta, view, displayAsOf]);
  const source = view === 'materials' ? warehouseSources[warehouse] : {
    code: meta.sourceCode,
    name: meta.sourceName,
    description: meta.sourceDescription,
  };

  const changeWarehouse = (value: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value === 'all') nextParams.delete('warehouse');
    else nextParams.set('warehouse', value);
    setSearchParams(nextParams, { replace: true });
  };
  const allRecords = useMemo(() => getRecords(view), [view]);
  const records = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    return allRecords.filter((record) => (
      (warehouse === 'all' || record.warehouse === warehouse)
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [allRecords, query, warehouse]);

  const rows = records.map((record) => {
    if (!record.materialCode) return record.cells;
    const cells = [...record.cells];
    const codeIndex = view === 'materials' ? 1 : 0;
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

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb={`Tồn kho / ${metaWithDate.title}`}
        title={metaWithDate.title}
        description={metaWithDate.description}
        action={(
          <button
            type="button"
            className="btn btn-secondary"
            disabled={records.length === 0}
            onClick={() => downloadCsv(`ton-kho-${view}-${displayAsOf.replaceAll('/', '-')}.csv`, metaWithDate.headers, records)}
          >
            Xuất CSV
          </button>
        )}
      />
      {view === 'materials' && (
        <SourceBanner code={source.code} name={source.name} description={source.description} />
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
          emptyMessage={view === 'lots' ? 'Chưa quản lý lô.' : 'Không có dữ liệu phù hợp.'}
        />
        <Pagination count={records.length} />
      </section>
    </div>
  );
}

