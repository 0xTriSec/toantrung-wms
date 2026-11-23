import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import { useAuth } from '../auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import { getAllStockTransactions, getMaterial, inventoryAsOf, type StockTransaction } from './inventoryData';
import { fetchInventoryJournal, type JournalMovement } from './journalApi';
import { subscribeInventoryChanged } from './inventoryRealtime';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox } from './components';
import VoucherPrint02VT from '../../components/VoucherPrint02VT';

type JournalOperationType = 'all' | StockTransaction['operationType'] | string;
type JournalStockType = 'all' | StockTransaction['stockType'];
type JournalTransactionType = 'all' | StockTransaction['type'];

const operationLabels: Record<StockTransaction['operationType'], string> = {
  PURCHASE_RECEIPT: 'Nhập mua',
  PROJECT_ISSUE: 'Xuất cho công trình',
  WARRANTY_ISSUE: 'Xuất gửi bảo hành',
  PROJECT_RETURN: 'Nhập hàng trả từ công trình',
  CANCELLATION_REVERSAL: 'Hoàn tồn do hủy phiếu xuất',
  RECEIPT_CANCELLATION: 'Đảo tồn do hủy phiếu nhập',
};

// Mã nghiệp vụ thật từ Inventory Core (transaction_type IN/OUT/RECEIPT/ISSUE...).
// Dùng riêng cho dòng API đã ghi sổ để hiển thị tiếng Việt thay vì mã thô.
const apiOperationLabels: Record<string, string> = {
  IN: 'Nhập kho',
  OUT: 'Xuất kho',
  RECEIPT: 'Nhập kho',
  ISSUE: 'Xuất kho',
  OPENING: 'Tồn đầu kỳ',
  RETURN: 'Nhập trả hàng',
  REVERSE_IN: 'Đảo tồn',
};

function operationLabel(code: string): string {
  return (
    (operationLabels as Record<string, string>)[code] ??
    apiOperationLabels[code] ??
    code
  );
}

interface JournalRecord {
  transaction: StockTransaction;
  searchText: string;
  materialName: string;
  unit: string;
  dateValue: number;
  dateIso: string;
}

function parseVietnameseDate(value: string): number {
  const [day, month, year] = value.split('/').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
}

function toDisplayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

function toDisplayDateTime(asOf: string): string {
  if (!asOf) return '';
  const d = new Date(asOf);
  if (Number.isNaN(d.getTime())) {
    const dateOnly = asOf.slice(0, 10);
    return toDisplayDate(dateOnly);
  }
  const date = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  return `${date} · ${time}`;
}

function buildJournalRecords(transactions: StockTransaction[]): JournalRecord[] {
  return transactions.map((transaction) => {
    const material = getMaterial(transaction.materialCode);
    return {
      transaction,
      searchText: [
        transaction.voucher,
        transaction.materialCode,
        material?.name,
        transaction.projectCode,
        transaction.spctCode,
        transaction.contractCode,
        transaction.departmentCode,
        transaction.lotCode,
        transaction.partner,
        transaction.description,
        operationLabels[transaction.operationType],
      ].filter(Boolean).join(' '),
      materialName: material?.name ?? '—',
      unit: material?.unit ?? '—',
      dateValue: parseVietnameseDate(transaction.date),
      dateIso: toIsoDate(transaction.date),
    };
  }).sort((a, b) => b.dateValue - a.dateValue);
}

function toMockTransaction(m: JournalMovement): StockTransaction {
  const direction = m.direction === 'IN' ? 'in' : 'out';
  return {
    date: toDisplayDate(m.documentDate),
    voucher: m.documentNumber,
    materialCode: m.materialCode,
    type: direction,
    // Giữ nguyên mã nghiệp vụ thật từ Inventory Core (IN/OUT/RECEIPT/ISSUE/OPENING...).
    // Không ép về PURCHASE_RECEIPT để nhãn tiếng Việt hiển thị đúng qua operationLabel().
    operationType: m.operationType as StockTransaction['operationType'],
    stockType: m.stockType,
    quantity: Number(m.quantity),
    unitPrice: 0,
    amount: 0,
    warehouse: m.warehouseCode as StockTransaction['warehouse'],
    projectCode: m.projectCode ?? undefined,
    spctCode: m.spctCode ?? undefined,
    contractCode: undefined,
    departmentCode: undefined,
    lotCode: m.lotCode ?? undefined,
    description: m.description ?? `${operationLabel(m.operationType)} · ${m.documentNumber}`,
    partner: m.partnerCode ?? undefined,
  };
}

function toApiRecord(m: JournalMovement): JournalRecord {
  const tx = toMockTransaction(m);
  const rawLabel = operationLabel(m.operationType);
  return {
    transaction: { ...tx, description: tx.description },
    searchText: [
      m.documentNumber,
      m.materialCode,
      m.materialName,
      m.projectCode,
      m.spctCode,
      m.partnerCode,
      m.lotCode,
      m.description,
      rawLabel,
    ].filter(Boolean).join(' '),
    materialName: m.materialName,
    unit: m.unit,
    dateValue: new Date(`${m.documentDate}T00:00:00+07:00`).getTime(),
    dateIso: m.documentDate,
  };
}

function JournalField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="journal-filter-field"><span>{label}</span>{children}</label>;
}

const PAGE_SIZE = 20;

export default function InventoryJournalPage({
  lockedDirection,
}: {
  lockedDirection?: 'in' | 'out';
} = {}) {
  const nav = useNavigate();
  let permissions: string[] = [];
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
  } catch {
    permissions = [];
  }
  const canCreateInbound = permissions.includes('inbound:manage');
  const canCreateOutbound = permissions.includes('outbound:create');
  const canViewJournal = permissions.includes('journal:view');
  const allTransactions = useMemo(() => getAllStockTransactions(), []);
  const journalRecords = useMemo(() => buildJournalRecords(allTransactions), [allTransactions]);
  const warehouseCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.warehouse, (counts.get(item.warehouse) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const stockTypeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.stockType, (counts.get(item.stockType) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const operationCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allTransactions.forEach((item) => counts.set(item.operationType, (counts.get(item.operationType) ?? 0) + 1));
    return counts;
  }, [allTransactions]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [warehouse, setWarehouse] = useState('all');
  const [stockType, setStockType] = useState<JournalStockType>('all');
  const [type, setType] = useState<JournalTransactionType>(lockedDirection ?? 'all');
  const [operationType, setOperationType] = useState<JournalOperationType>('all');
  const [lotCode, setLotCode] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [materialCode, setMaterialCode] = useState('');
  const [page, setPage] = useState(1);
  const [selectedRecord, setSelectedRecord] = useState<JournalRecord | null>(null);
  const [selectedApi, setSelectedApi] = useState<JournalMovement | null>(null);
  const [apiItems, setApiItems] = useState<JournalMovement[] | null>(null);
  const [apiTotal, setApiTotal] = useState(0);
  const [apiAsOf, setApiAsOf] = useState('');
  const [apiError, setApiError] = useState('');
  const [apiIsFallback, setApiIsFallback] = useState(false);
  const [apiLoading, setApiLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const invalidPeriod = Boolean(from && to && from > to);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [from, to, warehouse, stockType, type, operationType, lotCode, projectCode, materialCode, debouncedQuery]);

  // Realtime: phiếu nhập/xuất vừa CONFIRMED ở tab khác hiện ngay, không cần F5.
  // BroadcastChannel cross-tab + window event cùng-tab + focus/visibility + poll 10s.
  // Chỉ refetch, không đổi filter/page nên không ảnh hưởng nghiệp vụ.
  useEffect(() => {
    if (!canViewJournal || invalidPeriod) return;
    const bump = () => setRefreshTick((t) => t + 1);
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
  }, [canViewJournal, invalidPeriod]);

  // Khi route khóa chiều (Nhật ký nhập / Nhật ký xuất riêng), ép filter theo.
  useEffect(() => {
    if (lockedDirection) setType(lockedDirection);
  }, [lockedDirection]);

  useEffect(() => {
    if (!canViewJournal || invalidPeriod) return;
    let cancelled = false;
    setApiLoading(true);
    setApiError('');
    setApiIsFallback(false);
    void fetchInventoryJournal({
      from: from || undefined,
      to: to || undefined,
      warehouseCode: warehouse === 'all' ? undefined : warehouse,
      stockType: stockType === 'all' ? undefined : stockType,
      operationType: operationType === 'all' ? undefined : operationType,
      direction: type === 'all' ? undefined : type === 'in' ? 'IN' : 'OUT',
      lotCode: lotCode.trim() || undefined,
      projectCode: projectCode.trim() || undefined,
      materialCode: materialCode.trim() || undefined,
      q: debouncedQuery || undefined,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        setApiItems(res.items);
        setApiTotal(res.total);
        setApiAsOf(res.asOf);
        setApiIsFallback(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { response?: { status?: number; data?: { code?: string; message?: string } } })?.response;
        const http = (status as unknown as { status?: number })?.status;
        const isFallback = http === 401 || http === 403 || http === 503 || http === undefined;
        if (!isFallback) {
          // BUG-R17-01: loi nghiep vu (400/404/500...): KHONG roi ve du lieu mau.
          // Hien trang thai rong + bao loi that, khong gan nhan "du lieu mau".
          setApiError(`Không tải được nhật ký trực tiếp (mã ${http ?? 'lỗi mạng'}). Vui lòng thử lại.`);
          setApiItems([]);
          setApiTotal(0);
          setApiIsFallback(false);
          return;
        }
        if (http === 503) {
          setApiError(`Nguồn sổ cái chưa sẵn sàng (${(status as unknown as { data?: { code?: string } })?.data?.code ?? 'INVENTORY_SOURCE_UNAVAILABLE'}). Đang hiển thị dữ liệu mẫu.`);
        } else if (http === 403) {
          setApiError('Tài khoản chưa có quyền xem nhật ký. Đang hiển thị dữ liệu mẫu.');
        } else if (http === 401) {
          setApiError('Phiên đăng nhập hết hạn. Đang hiển thị dữ liệu mẫu.');
        } else {
          setApiError('Không tải được nhật ký trực tiếp. Đang hiển thị dữ liệu mẫu.');
        }
        setApiIsFallback(true);
        setApiItems(null);
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewJournal, invalidPeriod, from, to, warehouse, stockType, type, operationType, lotCode, projectCode, materialCode, debouncedQuery, page, refreshTick]);

  const useApi = canViewJournal && apiItems !== null && !apiError;
  const isBusinessError = Boolean(apiError) && !apiIsFallback;

  const apiRecords = useMemo(() => {
    if (!apiItems) return [];
    // BE đã lọc server-side (q, direction, kho, loại tồn, nghiệp vụ...) + phân trang.
    // Không lọc lại client để Tìm nhanh tìm xuyên trang.
    return apiItems.map(toApiRecord);
  }, [apiItems]);

  const records = useMemo(() => {
    if (invalidPeriod) return [];
    if (useApi) return apiRecords;
    if (isBusinessError) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    const normalizedLot = lotCode.trim().toLocaleLowerCase('vi');
    const normalizedProject = projectCode.trim().toLocaleLowerCase('vi');
    const normalizedMaterial = materialCode.trim().toLocaleLowerCase('vi');

    return journalRecords.filter((record) => (
      (!from || record.dateIso >= from)
      && (!to || record.dateIso <= to)
      && (warehouse === 'all' || record.transaction.warehouse === warehouse)
      && (stockType === 'all' || record.transaction.stockType === stockType)
      && (type === 'all' || record.transaction.type === type)
      && (operationType === 'all' || record.transaction.operationType === operationType)
      && (!normalizedLot || record.transaction.lotCode?.toLocaleLowerCase('vi').includes(normalizedLot))
      && (!normalizedProject || record.transaction.projectCode?.toLocaleLowerCase('vi').includes(normalizedProject))
      && (!normalizedMaterial || record.transaction.materialCode.toLocaleLowerCase('vi').includes(normalizedMaterial))
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [from, invalidPeriod, lotCode, operationType, projectCode, materialCode, query, stockType, to, type, warehouse, journalRecords, apiRecords, useApi, isBusinessError]);

  const isDirectionLocked = Boolean(lockedDirection);
  const directionOptions = isDirectionLocked
    ? [{ value: lockedDirection as string, label: lockedDirection === 'in' ? 'Nhập kho' : 'Xuất kho' }]
    : [{ value: 'all', label: 'Nhập và xuất' }, { value: 'in', label: 'Nhập kho' }, { value: 'out', label: 'Xuất kho' }];
  const activeFilterCount = [from, to, warehouse !== 'all', stockType !== 'all', !isDirectionLocked && type !== 'all', operationType !== 'all', lotCode, projectCode, materialCode, query]
    .filter(Boolean)
    .length;

  const emptyMessage = useMemo(() => {
    if (isBusinessError) return apiError || 'Không tải được nhật ký trực tiếp. Vui lòng thử lại.';
    if (invalidPeriod) return 'Khoảng ngày không hợp lệ. Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.';
    if (!activeFilterCount) {
      return useApi ? 'Chưa có giao dịch nào trong hệ thống.' : 'Chưa có giao dịch trong dữ liệu mẫu.';
    }
    const reasons: string[] = [];
    if (warehouse !== 'all') reasons.push(`kho ${warehouse}`);
    if (stockType !== 'all') reasons.push(`loại tồn ${stockType}`);
    if (operationType !== 'all') reasons.push(`nghiệp vụ ${operationType}`);
    if (!isDirectionLocked && type !== 'all') reasons.push(type === 'in' ? 'chiều nhập kho' : 'chiều xuất kho');
    if (materialCode.trim()) reasons.push(`mã vật tư “${materialCode.trim()}”`);
    if (lotCode.trim()) reasons.push(`mã lô “${lotCode.trim()}”`);
    if (projectCode.trim()) reasons.push(`công trình/SPCT “${projectCode.trim()}”`);
    if (query.trim()) reasons.push(`từ khóa “${query.trim()}”`);
    const scope = reasons.length ? ` (${reasons.join(', ')})` : '';
    return useApi
      ? `Không có giao dịch đã ghi sổ phù hợp với bộ lọc${scope}.`
      : `Không có giao dịch mẫu phù hợp với bộ lọc${scope}. Dữ liệu mẫu hiện chỉ có ${allTransactions.length} giao dịch tại kho KCTY.`;
  }, [activeFilterCount, allTransactions.length, invalidPeriod, isDirectionLocked, lotCode, materialCode, operationType, projectCode, query, stockType, type, useApi, warehouse, isBusinessError, apiError]);

  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setFrom('');
    setTo('');
    setWarehouse('all');
    setStockType('all');
    setType(lockedDirection ?? 'all');
    setOperationType('all');
    setLotCode('');
    setProjectCode('');
    setMaterialCode('');
    setPage(1);
  };

  const totalPages = useApi ? Math.max(1, Math.ceil(apiTotal / PAGE_SIZE)) : 1;
  const totalLabel = useApi ? apiTotal : journalRecords.length;

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const rows = records.map((record) => {
    const transaction = record.transaction;
    const apiRow = useApi ? apiItems?.find((m) => m.documentNumber === transaction.voucher && m.materialCode === transaction.materialCode) : undefined;
    const statusLabel = useApi ? (apiRow?.status === 'POSTED' ? 'Đã ghi sổ' : (apiRow?.status ?? 'Đã ghi sổ')) : '—';
    return [
      transaction.date,
      <button className="table-link" type="button" onClick={() => {
        setSelectedRecord(record);
        setSelectedApi(apiRow ?? null);
      }} aria-label={`Xem chi tiết dòng ${transaction.voucher} ${transaction.materialCode}`}>
        {transaction.voucher}
      </button>,
      <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập' : 'Xuất'}</span>,
      operationLabel(transaction.operationType),
      transaction.description,
      transaction.materialCode,
      record.materialName,
      record.unit,
      transaction.lotCode || 'Chưa quản lý lô',
      transaction.warehouse,
      transaction.partner || '—',
      transaction.spctCode || '—',
      apiRow?.partnerCode ? '—' : (transaction.contractCode || '—'),
      '—',
      transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
      transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
      statusLabel,
    ];
  });

  return (
    <div className="journal-page">
      <PageHeader
        title={lockedDirection === 'in' ? 'Nhật ký nhập' : lockedDirection === 'out' ? 'Nhật ký xuất' : 'Nhật ký nhập – xuất'}
        description={
          useApi ? (
            <span className="journal-subtitle-live">
              <span aria-hidden="true" className="live-dot" />
              <span>Số liệu đã ghi sổ <b>{apiAsOf ? toDisplayDateTime(apiAsOf) : 'đang đồng bộ...'}</b> · Chỉ hiển thị phiếu đã hoàn thành</span>
            </span>
          ) : (
            `Giao dịch mẫu từ bảng kê nhập và xuất đến ngày ${inventoryAsOf}`
          )
        }
      />
      <div className="journal-toolbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 32, margin: '0 0 12px' }}>
        {canCreateInbound && (
          <button type="button" className="btn btn-secondary journal-btn journal-btn-inbound" onClick={() => nav(ROUTES.inboundCreate)}>+ Tạo lệnh nhập</button>
        )}
        {canCreateOutbound && (
          <button type="button" className="btn btn-primary journal-btn" style={{ marginLeft: 32 }} onClick={() => nav(ROUTES.outbound)}>+ Tạo lệnh xuất</button>
        )}
      </div>
      <section className="card table-card">
        <div className="filters journal-filters">
          <SearchBox label="Tìm nhanh" value={query} onChange={setQuery} placeholder="Mã vật tư, chứng từ, đối tượng..." />
          <JournalField label="Từ ngày"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></JournalField>
          <JournalField label="Đến ngày"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></JournalField>
          <FilterSelect
            label="Kho"
            showLabel
            value={warehouse}
            onChange={setWarehouse}
            options={[
              { value: 'all', label: 'Tất cả kho', count: useApi ? undefined : allTransactions.length },
              { value: 'KCTY', label: 'KCTY · Kho công ty', count: useApi ? undefined : warehouseCounts.get('KCTY') ?? 0 },
              { value: 'KHOTP', label: 'KHOTP · Kho thành phẩm', count: useApi ? undefined : warehouseCounts.get('KHOTP') ?? 0 },
              { value: 'THUHOI', label: 'THUHOI · Kho thu hồi', count: useApi ? undefined : warehouseCounts.get('THUHOI') ?? 0 },
            ]}
          />
          <FilterSelect
            label="Chiều giao dịch"
            showLabel
            value={type}
            onChange={(value) => setType(value as JournalTransactionType)}
            options={directionOptions}
          />
        </div>
        <div className="journal-filter-details">
          <JournalField label="Loại tồn">
            <select value={stockType} onChange={(event) => setStockType(event.target.value as JournalStockType)} aria-label="Loại tồn">
              <option value="all">Tất cả loại tồn{useApi ? '' : ` (${allTransactions.length})`}</option>
              <option value="MATERIAL">Vật tư{useApi ? '' : ` (${stockTypeCounts.get('MATERIAL') ?? 0})`}</option>
              <option value="TOOL">Công cụ dụng cụ{useApi ? '' : ` (${stockTypeCounts.get('TOOL') ?? 0})`}</option>
              <option value="RECOVERED">Vật tư thu hồi{useApi ? '' : ` (${stockTypeCounts.get('RECOVERED') ?? 0})`}</option>
            </select>
          </JournalField>
          <JournalField label="Loại nghiệp vụ">
            <select value={operationType} onChange={(event) => setOperationType(event.target.value as JournalOperationType)} aria-label="Loại nghiệp vụ">
              <option value="all">Tất cả nghiệp vụ{useApi ? '' : ` (${allTransactions.length})`}</option>
              {(Object.entries(operationLabels) as Array<[StockTransaction['operationType'], string]>).map(([value, label]) => (
                <option key={value} value={value}>{label}{useApi ? '' : ` (${operationCounts.get(value) ?? 0})`}</option>
              ))}
            </select>
          </JournalField>
          <JournalField label="Mã vật tư">
            <input value={materialCode} onChange={(event) => setMaterialCode(event.target.value)} placeholder="Nhập mã vật tư" aria-label="Mã vật tư" />
          </JournalField>
          <JournalField label="Mã lô">
            <input value={lotCode} onChange={(event) => setLotCode(event.target.value)} placeholder="Chưa quản lý lô" aria-label="Mã lô" />
          </JournalField>
          <JournalField label="Mã công trình / SPCT">
            <input value={projectCode} onChange={(event) => setProjectCode(event.target.value)} placeholder="Nhập mã công trình hoặc SPCT" aria-label="Mã công trình" />
          </JournalField>
          <div className={activeFilterCount ? 'journal-filter-actions journal-filter-actions--active' : 'journal-filter-actions'}>
            <span>{activeFilterCount ? `${activeFilterCount} bộ lọc đang dùng` : 'Chưa áp dụng bộ lọc'}</span>
            <button
              type="button"
              className={activeFilterCount ? 'btn journal-btn-clear' : 'btn btn-secondary'}
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Xóa lọc
            </button>
          </div>
        </div>
        {invalidPeriod && <div className="journal-validation" role="alert">Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.</div>}
        {apiLoading && <div className="journal-result-summary">Đang tải nhật ký trực tiếp...</div>}
        {!apiLoading && apiError && <div className="journal-validation" role="alert">{apiError}</div>}
        {!apiLoading && !apiError && (
          <div className="journal-result-summary">
            {            useApi
              ? `Hiển thị ${records.length} / ${apiTotal} dòng đã ghi sổ, mới nhất lên đầu. Dấu “—” là trường chưa có trong nguồn.`
              : `Hiển thị ${records.length} / ${totalLabel} dòng giao dịch mẫu. Dấu “—” là trường chưa có trong dữ liệu nguồn; trạng thái và người ghi chưa được xác nhận.`}
          </div>
        )}
        <DataTable
          headers={['Ngày CT', 'Số CT', 'Chiều', 'Loại nghiệp vụ', 'Diễn giải', 'Mã VT', 'Tên VT', 'ĐVT', 'Mã lô', 'Kho', 'Mã KH / Đối tượng', 'Mã SPCT', 'Mã HĐ', 'Mã BP', 'SL nhập', 'SL xuất', 'Trạng thái']}
          rows={rows}
          emptyMessage={emptyMessage}
        />
        {useApi ? (
          <Pagination count={apiTotal} page={page} totalPages={totalPages} onPageChange={setPage} />
        ) : (
          <Pagination count={records.length} />
        )}
      </section>

      {selectedRecord && (() => {
        // Đồng bộ form chi tiết nhật ký về đúng mẫu hóa đơn 02-VT như phiếu
        // nhập/xuất (BA 2026-11-23 20h): modal trước đây dùng info-grid riêng
        // nên nhìn khác hẳn hóa đơn. Nay render chung VoucherPrint02VT —
        // pure UI, KHÔNG đụng API/BE; giữ lại khối audit nhỏ bên dưới để vẫn
        // truy vết được Người ghi / SPCT / HĐ / BP / Trạng thái sổ cái.
        const lockedIsOut = lockedDirection === 'out';
        const lockedIsIn = lockedDirection === 'in';
        const isOutbound = lockedIsOut || (!lockedIsIn && selectedRecord.transaction.type === 'out');
        const auditParty = selectedRecord.transaction.partner || selectedApi?.partnerCode || undefined;
        const auditCreator = selectedApi?.performedById ? `Người ghi ${selectedApi.performedById.slice(0, 8)}` : undefined;
        const auditDescription = selectedApi?.description ?? selectedRecord.transaction.description;
        return (
        <div className="modal-backdrop" onMouseDown={() => setSelectedRecord(null)}>
          <div className="modal voucher-modal" role="dialog" aria-modal="true" aria-label={`Chi tiết dòng nhật ký ${selectedRecord.transaction.voucher} ${selectedRecord.transaction.materialCode}`} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => { setSelectedRecord(null); setSelectedApi(null); }} aria-label="Đóng"><AppIcon name="close" /></button>
            <div className="detail-head">
              <div><span>{useApi ? 'Chi tiết dòng nhật ký · đã ghi sổ' : 'Chi tiết dòng nhật ký · dữ liệu mẫu'}</span><b>{selectedRecord.transaction.voucher}</b></div>
              <Badge tone={useApi ? 'green' : 'gray'}>{useApi ? 'Đã ghi sổ' : 'Chưa có trạng thái nguồn'}</Badge>
            </div>
            <VoucherPrint02VT
              kind={isOutbound ? 'outbound' : 'inbound'}
              documentNumber={selectedRecord.transaction.voucher}
              documentDate={selectedRecord.dateIso}
              partyName={auditParty}
              warehouse={selectedRecord.transaction.warehouse}
              reason={auditDescription || undefined}
              location={selectedRecord.transaction.lotCode || selectedApi?.lotCode || undefined}
              creatorName={auditCreator}
              lines={[{
                materialName: selectedRecord.materialName,
                materialCode: selectedRecord.transaction.materialCode,
                unit: selectedRecord.unit,
                quantityOrdered: selectedRecord.transaction.quantity,
                quantityActual: selectedRecord.transaction.quantity,
                unitPrice: selectedRecord.transaction.unitPrice,
              }]}
            />
            <div className="info-grid" style={{ marginTop: 12 }}>
              <div><span>Loại tồn</span><b>{selectedRecord.transaction.stockType === 'MATERIAL' ? 'Vật tư' : selectedRecord.transaction.stockType === 'TOOL' ? 'Công cụ dụng cụ' : 'Vật tư thu hồi'}</b></div>
              <div><span>Đối tượng</span><b>{auditParty || '—'}</b></div>
              <div><span>Mã SPCT</span><b>{selectedRecord.transaction.spctCode || selectedApi?.spctCode || '—'}</b></div>
              <div><span>Mã HĐ</span><b>{selectedApi ? '—' : (selectedRecord.transaction.contractCode || '—')}</b></div>
              <div><span>Mã BP</span><b>{selectedRecord.transaction.departmentCode || '—'}</b></div>
              <div><span>Người ghi</span><b>{selectedApi?.performedById ? selectedApi.performedById.slice(0, 8) : '—'}</b></div>
              <div><span>Trạng thái</span><b>{useApi ? (selectedApi?.status ?? 'POSTED') : '—'}</b></div>
              <div><span>Diễn giải</span><b>{auditDescription}</b></div>
            </div>
            <div className="modal-actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary voucher-no-print" onClick={() => window.print()}>In phiếu</button>
              <button type="button" className="btn btn-primary" onClick={() => { setSelectedRecord(null); setSelectedApi(null); }}>Đóng</button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
