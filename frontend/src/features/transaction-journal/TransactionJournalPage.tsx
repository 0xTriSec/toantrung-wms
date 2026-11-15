import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FileExcelOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import { ROUTES } from '../../routes/paths';
import { useAuth } from '../auth/AuthContext';
import { fetchInboundVouchers } from '../inbound-voucher/inboundVoucherApi';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox } from '../inventory/components';
import { fetchInventoryJournal } from '../inventory/journalApi';
import { fetchOutboundVouchers } from '../outbound-voucher/outboundVoucherApi';
import {
  buildInboundApiEntries,
  buildMovementEntries,
  buildOutboundApiEntries,
  journalStatusLabels,
  journalStatusTone,
  loadJournalEntries,
  loadPersistedJournalEntries,
  mergeJournalEntries,
  type JournalDirection,
  type JournalEntry,
  type JournalStatus,
} from './journalData';

type DirectionFilter = 'ALL' | JournalDirection;
type StatusFilter = 'ALL' | JournalStatus;
const PAGE_SIZE = 20;

interface JournalLocationState {
  successMessage?: string;
}

interface JournalState {
  fallbackEntries: JournalEntry[];
  persistedEntries: JournalEntry[];
  error: string;
}

function readJournalState(): JournalState {
  try {
    return {
      fallbackEntries: loadJournalEntries(),
      persistedEntries: loadPersistedJournalEntries(),
      error: '',
    };
  } catch (error) {
    return {
      fallbackEntries: [],
      persistedEntries: [],
      error: error instanceof Error ? error.message : 'Không tải được Nhật ký nhập – xuất.',
    };
  }
}

function JournalField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="journal-filter-field"><span>{label}</span>{children}</label>;
}

function formatDate(value: string): string {
  if (!value) return '—';
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('vi-VN');
}

export default function TransactionJournalPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const initialLocationState = location.state as JournalLocationState | null;
  const [flashMessage] = useState(initialLocationState?.successMessage ?? '');
  const [{ fallbackEntries, persistedEntries, error: localError }, setJournalState] = useState(readJournalState);
  const [remoteEntries, setRemoteEntries] = useState<JournalEntry[] | null>(null);
  const [remoteError, setRemoteError] = useState('');
  const [remoteLoading, setRemoteLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [warehouse, setWarehouse] = useState('ALL');
  const [direction, setDirection] = useState<DirectionFilter>('ALL');
  const [operation, setOperation] = useState('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(null);
  const invalidPeriod = Boolean(from && to && from > to);

  const permissions = user?.permissions ?? [];
  const canCreateInbound = permissions.includes('inbound:manage');
  const canCreateOutbound = permissions.includes('outbound:create');
  const canViewOutbound = permissions.includes('outbound:view');

  const reloadLocal = useCallback(() => setJournalState(readJournalState()), []);

  const reloadRemote = useCallback(async () => {
    setRemoteLoading(true);
    const requests: Array<Promise<JournalEntry[]>> = [
      fetchInventoryJournal({ page: 1, pageSize: 100 }).then((response) => buildMovementEntries(response.items)),
      fetchInboundVouchers(1, 100).then((response) => buildInboundApiEntries(response.items)),
    ];
    if (canViewOutbound) {
      requests.push(fetchOutboundVouchers(1, 100).then((response) => buildOutboundApiEntries(response.items)));
    }

    const results = await Promise.allSettled(requests);
    const fulfilled = results.filter((result): result is PromiseFulfilledResult<JournalEntry[]> => result.status === 'fulfilled');
    if (fulfilled.length > 0) {
      setRemoteEntries(mergeJournalEntries(...fulfilled.map((result) => result.value)));
      setRemoteError(results.some((result) => result.status === 'rejected')
        ? 'Một số nguồn dữ liệu trực tuyến chưa sẵn sàng; hệ thống đang kết hợp dữ liệu đã tải với dữ liệu kiểm thử.'
        : '');
    } else {
      setRemoteEntries(null);
      setRemoteError('Chưa kết nối được dữ liệu trực tuyến; hệ thống đang hiển thị dữ liệu kiểm thử trên máy.');
    }
    setRemoteLoading(false);
  }, [canViewOutbound]);

  useEffect(() => {
    if (initialLocationState?.successMessage) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [initialLocationState?.successMessage, location.pathname, navigate]);

  useEffect(() => {
    void reloadRemote();
  }, [reloadRemote]);

  useEffect(() => {
    window.addEventListener('focus', reloadLocal);
    window.addEventListener('storage', reloadLocal);
    return () => {
      window.removeEventListener('focus', reloadLocal);
      window.removeEventListener('storage', reloadLocal);
    };
  }, [reloadLocal]);

  const entries = useMemo(
    () => remoteEntries === null
      ? fallbackEntries
      : mergeJournalEntries(remoteEntries, persistedEntries),
    [fallbackEntries, persistedEntries, remoteEntries],
  );

  const warehouses = useMemo(() => [...new Set(entries.map((entry) => entry.warehouseCode))].sort(), [entries]);
  const operations = useMemo(() => {
    const unique = new Map(entries.map((entry) => [entry.operationCode, entry.operationLabel]));
    return [...unique.entries()].sort((left, right) => left[1].localeCompare(right[1], 'vi'));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (invalidPeriod) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    return entries.filter((entry) => (
      (!from || entry.documentDate >= from)
      && (!to || entry.documentDate <= to)
      && (warehouse === 'ALL' || entry.warehouseCode === warehouse)
      && (direction === 'ALL' || entry.direction === direction)
      && (operation === 'ALL' || entry.operationCode === operation)
      && (status === 'ALL' || entry.status === status)
      && (!normalizedQuery || entry.searchText.includes(normalizedQuery))
    ));
  }, [direction, entries, from, invalidPeriod, operation, query, status, to, warehouse]);

  useEffect(() => {
    setPage(1);
  }, [direction, from, operation, query, status, to, warehouse]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const pagedEntries = useMemo(
    () => filteredEntries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredEntries, page],
  );

  const activeFilterCount = [query, from, to, warehouse !== 'ALL', direction !== 'ALL', operation !== 'ALL', status !== 'ALL']
    .filter(Boolean).length;

  const clearFilters = () => {
    setQuery('');
    setFrom('');
    setTo('');
    setWarehouse('ALL');
    setDirection('ALL');
    setOperation('ALL');
    setStatus('ALL');
  };

  const openCreateInbound = () => navigate(ROUTES.inboundCreate, { state: { returnTo: ROUTES.journal } });
  const openImportInbound = () => navigate(ROUTES.inbound, { state: { openImport: true, returnTo: ROUTES.journal } });
  const openCreateOutbound = () => navigate(`${ROUTES.outbound}?create=1&returnTo=${encodeURIComponent(ROUTES.journal)}`);

  const rows = pagedEntries.map((entry) => [
    formatDate(entry.documentDate),
    <button type="button" className="table-link" onClick={() => setSelectedEntry(entry)}>{entry.documentNumber}</button>,
    <span className={`type ${entry.direction === 'IN' ? 'in' : 'out'}`}>{entry.direction === 'IN' ? 'Nhập' : 'Xuất'}</span>,
    entry.operationLabel,
    entry.warehouseCode,
    entry.party,
    entry.lineCount,
    entry.totalQuantity.toLocaleString('vi-VN'),
    entry.actor,
    <Badge tone={journalStatusTone(entry.status)}>{journalStatusLabels[entry.status]}</Badge>,
    <button type="button" className="btn btn-secondary journal-row-action" onClick={() => setSelectedEntry(entry)}>Xem</button>,
  ]);

  const openSource = (entry: JournalEntry) => {
    if (entry.direction === 'IN') {
      navigate(`${ROUTES.inbound}/${entry.sourceId}`);
      return;
    }
    navigate(ROUTES.outbound, { state: { voucherCode: entry.documentNumber } });
  };

  return (
    <div className="journal-page">
      <PageHeader
        breadcrumb="Sổ nhật ký / Nhật ký nhập – xuất"
        title="Nhật ký nhập – xuất"
        description="Theo dõi tập trung các lệnh nhập và xuất kho theo trạng thái chứng từ"
        action={(
          <div className="journal-create-actions">
            {(canCreateInbound || canCreateOutbound) && (
              <details className="journal-create-menu">
                <summary className="btn btn-primary" aria-label="Tạo lệnh">
                  <span>+ Tạo lệnh</span>
                  <AppIcon name="chevron" size={14} />
                </summary>
                <div className="journal-create-menu-popover">
                  {canCreateInbound && (
                    <button type="button" onClick={openCreateInbound}>
                      <AppIcon name="in" size={16} />
                      <span><b>Tạo lệnh nhập</b><small>Lập phiếu nhập kho mới</small></span>
                    </button>
                  )}
                  {canCreateOutbound && (
                    <button type="button" onClick={openCreateOutbound}>
                      <AppIcon name="out" size={16} />
                      <span><b>Tạo lệnh xuất</b><small>Lập phiếu xuất kho mới</small></span>
                    </button>
                  )}
                </div>
              </details>
            )}
            {canCreateInbound && (
              <button type="button" className="btn btn-secondary journal-import-button" onClick={openImportInbound}>
                <FileExcelOutlined aria-hidden="true" />
                <span>Import phiếu nhập</span>
              </button>
            )}
          </div>
        )}
      />

      {flashMessage && <div className="journal-success" role="status">{flashMessage}</div>}
      {remoteLoading && <div className="journal-result-summary" role="status">Đang đồng bộ Nhật ký nhập – xuất...</div>}
      {(remoteError || localError) && (
        <div className="journal-validation" role="alert">
          {remoteError || localError}{' '}
          <button type="button" className="table-link" onClick={() => { reloadLocal(); void reloadRemote(); }}>Thử lại</button>
        </div>
      )}

      <section className="card table-card">
        <div className="filters journal-filters">
          <SearchBox value={query} onChange={setQuery} placeholder="Số chứng từ, đối tượng, người ghi..." />
          <FilterSelect
            label="Chiều nghiệp vụ"
            value={direction}
            onChange={(value) => setDirection(value as DirectionFilter)}
            options={[{ value: 'ALL', label: 'Nhập và xuất' }, { value: 'IN', label: 'Nhập kho' }, { value: 'OUT', label: 'Xuất kho' }]}
          />
          <FilterSelect
            label="Kho"
            value={warehouse}
            onChange={setWarehouse}
            options={[{ value: 'ALL', label: 'Tất cả kho' }, ...warehouses.map((value) => ({ value, label: value }))]}
          />
          <FilterSelect
            label="Trạng thái"
            value={status}
            onChange={(value) => setStatus(value as StatusFilter)}
            options={[
              { value: 'ALL', label: 'Tất cả trạng thái' },
              ...([...new Set(entries.map((entry) => entry.status))] as JournalStatus[]).map((value) => ({ value, label: journalStatusLabels[value] })),
            ]}
          />
        </div>

        <div className="journal-filter-details">
          <JournalField label="Từ ngày"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></JournalField>
          <JournalField label="Đến ngày"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></JournalField>
          <JournalField label="Loại nghiệp vụ">
            <select value={operation} onChange={(event) => setOperation(event.target.value)} aria-label="Loại nghiệp vụ">
              <option value="ALL">Tất cả nghiệp vụ</option>
              {operations.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </JournalField>
          <div className="journal-filter-actions journal-filter-actions-inline">
            <span>{activeFilterCount ? `${activeFilterCount} bộ lọc đang dùng` : 'Chưa áp dụng bộ lọc'}</span>
            <button type="button" className="btn btn-secondary" onClick={clearFilters} disabled={activeFilterCount === 0}>Xóa lọc</button>
          </div>
        </div>

        {invalidPeriod && <div className="journal-validation" role="alert">Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.</div>}
        <div className="journal-result-summary">Hiển thị {filteredEntries.length} / {entries.length} chứng từ.</div>
        <DataTable
          headers={['Ngày CT', 'Số CT', 'Chiều', 'Loại nghiệp vụ', 'Kho', 'Đối tượng', 'Số dòng', 'Tổng SL', 'Người ghi / xác nhận', 'Trạng thái', 'Thao tác']}
          rows={rows}
          emptyMessage={invalidPeriod ? 'Khoảng ngày không hợp lệ.' : 'Không có chứng từ phù hợp với bộ lọc.'}
        />
        <Pagination count={filteredEntries.length} page={page} totalPages={totalPages} onPageChange={setPage} />
      </section>

      {selectedEntry && (
        <div className="modal-backdrop" onMouseDown={() => setSelectedEntry(null)}>
          <div className="modal voucher-modal" role="dialog" aria-modal="true" aria-label={`Chi tiết chứng từ ${selectedEntry.documentNumber}`} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setSelectedEntry(null)} aria-label="Đóng"><AppIcon name="close" /></button>
            <div className="detail-head">
              <div><span>Chi tiết lệnh {selectedEntry.direction === 'IN' ? 'nhập' : 'xuất'}</span><b>{selectedEntry.documentNumber}</b></div>
              <Badge tone={journalStatusTone(selectedEntry.status)}>{journalStatusLabels[selectedEntry.status]}</Badge>
            </div>
            <div className="info-grid">
              <div><span>Ngày chứng từ</span><b>{formatDate(selectedEntry.documentDate)}</b></div>
              <div><span>Chiều nghiệp vụ</span><b>{selectedEntry.direction === 'IN' ? 'Nhập kho' : 'Xuất kho'}</b></div>
              <div><span>Loại nghiệp vụ</span><b>{selectedEntry.operationLabel}</b></div>
              <div><span>Kho</span><b>{selectedEntry.warehouseCode}</b></div>
              <div><span>Đối tượng</span><b>{selectedEntry.party}</b></div>
              <div><span>Người ghi / xác nhận</span><b>{selectedEntry.actor}</b></div>
              <div><span>Số dòng vật tư</span><b>{selectedEntry.lineCount}</b></div>
              <div><span>Tổng số lượng</span><b>{selectedEntry.totalQuantity.toLocaleString('vi-VN')}</b></div>
              <div><span>Diễn giải</span><b>{selectedEntry.description}</b></div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedEntry(null)}>Đóng</button>
              <button type="button" className="btn btn-primary" onClick={() => openSource(selectedEntry)}>{selectedEntry.direction === 'IN' ? 'Mở phiếu nhập' : 'Mở danh sách phiếu xuất'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
