import { useMemo, useState, type ReactNode } from 'react';
import { AppIcon } from '../../components/layout/AppIcon';
import { getAllStockTransactions, getMaterial, inventoryAsOf, type StockTransaction } from './inventoryData';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox } from './components';

type JournalStockType = 'all' | 'MATERIAL' | 'TOOL' | 'RECOVERED';
type JournalTransactionType = 'all' | 'in' | 'out';
type JournalOperationType = 'all' | StockTransaction['operationType'];

const operationLabels: Record<StockTransaction['operationType'], string> = {
  PURCHASE_RECEIPT: 'Nhập mua',
  PROJECT_ISSUE: 'Xuất cho công trình',
  WARRANTY_ISSUE: 'Xuất gửi bảo hành',
  PROJECT_RETURN: 'Nhập hàng trả từ công trình',
  CANCELLATION_REVERSAL: 'Hoàn tồn do hủy phiếu xuất',
  RECEIPT_CANCELLATION: 'Đảo tồn do hủy phiếu nhập',
};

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

const formatMoney = (value: number) => `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;

function JournalField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="journal-filter-field"><span>{label}</span>{children}</label>;
}

export default function InventoryJournalPage() {
  const allTransactions = useMemo(() => getAllStockTransactions(), []);
  const journalRecords = useMemo(() => buildJournalRecords(allTransactions), [allTransactions]);
  const availableWarehouses = useMemo(() => new Set(allTransactions.map((item) => item.warehouse)), [allTransactions]);
  const availableStockTypes = useMemo(() => new Set(allTransactions.map((item) => item.stockType)), [allTransactions]);
  const availableOperations = useMemo(() => new Set(allTransactions.map((item) => item.operationType)), [allTransactions]);
  const hasLotData = useMemo(() => allTransactions.some((item) => Boolean(item.lotCode)), [allTransactions]);
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [warehouse, setWarehouse] = useState('all');
  const [stockType, setStockType] = useState<JournalStockType>('all');
  const [type, setType] = useState<JournalTransactionType>('all');
  const [operationType, setOperationType] = useState<JournalOperationType>('all');
  const [lotCode, setLotCode] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<JournalRecord | null>(null);
  const invalidPeriod = Boolean(from && to && from > to);

  const records = useMemo(() => {
    if (invalidPeriod) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    const normalizedLot = lotCode.trim().toLocaleLowerCase('vi');
    const normalizedProject = projectCode.trim().toLocaleLowerCase('vi');

    return journalRecords.filter((record) => (
      (!from || record.dateIso >= from)
      && (!to || record.dateIso <= to)
      && (warehouse === 'all' || record.transaction.warehouse === warehouse)
      && (stockType === 'all' || record.transaction.stockType === stockType)
      && (type === 'all' || record.transaction.type === type)
      && (operationType === 'all' || record.transaction.operationType === operationType)
      && (!normalizedLot || record.transaction.lotCode?.toLocaleLowerCase('vi').includes(normalizedLot))
      && (!normalizedProject || record.transaction.projectCode?.toLocaleLowerCase('vi').includes(normalizedProject))
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [from, invalidPeriod, lotCode, operationType, projectCode, query, stockType, to, type, warehouse]);

  const activeFilterCount = [from, to, warehouse !== 'all', stockType !== 'all', type !== 'all', operationType !== 'all', lotCode, projectCode, query]
    .filter(Boolean)
    .length;

  const clearFilters = () => {
    setQuery('');
    setFrom('');
    setTo('');
    setWarehouse('all');
    setStockType('all');
    setType('all');
    setOperationType('all');
    setLotCode('');
    setProjectCode('');
  };

  const rows = records.map((record) => {
    const transaction = record.transaction;
    return [
      transaction.date,
      <button className="table-link" type="button" onClick={() => setSelectedRecord(record)} aria-label={`Xem chi tiết dòng ${transaction.voucher} ${transaction.materialCode}`}>
        {transaction.voucher}
      </button>,
      <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập' : 'Xuất'}</span>,
      operationLabels[transaction.operationType],
      transaction.description,
      transaction.materialCode,
      record.materialName,
      record.unit,
      transaction.lotCode || '—',
      transaction.warehouse,
      transaction.partner || '—',
      transaction.spctCode || '—',
      transaction.contractCode || '—',
      transaction.departmentCode || '—',
      transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
      transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
      '—',
    ];
  });

  return (
    <div className="journal-page">
      <PageHeader
        breadcrumb="Tồn kho / Nhật ký nhập – xuất"
        title="Nhật ký nhập – xuất"
        description={`Giao dịch mẫu từ bảng kê nhập và xuất đến ngày ${inventoryAsOf}`}
        action={<span className="journal-mode">Dữ liệu mock</span>}
      />
      <section className="card table-card">
        <div className="filters journal-filters">
          <SearchBox value={query} onChange={setQuery} placeholder="Mã vật tư, chứng từ, đối tượng..." />
          <JournalField label="Từ ngày"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></JournalField>
          <JournalField label="Đến ngày"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></JournalField>
          <FilterSelect
            label="Kho"
            value={warehouse}
            onChange={setWarehouse}
            options={[
              { value: 'all', label: 'Tất cả kho' },
              { value: 'KCTY', label: 'KCTY · Kho công ty', disabled: !availableWarehouses.has('KCTY') },
              { value: 'KHOTP', label: availableWarehouses.has('KHOTP') ? 'KHOTP · Kho thành phẩm' : 'KHOTP · Chưa có giao dịch mẫu', disabled: !availableWarehouses.has('KHOTP') },
              { value: 'THUHOI', label: availableWarehouses.has('THUHOI') ? 'THUHOI · Kho thu hồi' : 'THUHOI · Chưa có giao dịch mẫu', disabled: !availableWarehouses.has('THUHOI') },
            ]}
          />
          <FilterSelect
            label="Chiều giao dịch"
            value={type}
            onChange={(value) => setType(value as JournalTransactionType)}
            options={[{ value: 'all', label: 'Nhập và xuất' }, { value: 'in', label: 'Nhập kho' }, { value: 'out', label: 'Xuất kho' }]}
          />
        </div>
        <div className="journal-filter-details">
          <JournalField label="Loại tồn">
            <select value={stockType} onChange={(event) => setStockType(event.target.value as JournalStockType)} aria-label="Loại tồn">
              <option value="all">Tất cả loại tồn</option>
              <option value="MATERIAL" disabled={!availableStockTypes.has('MATERIAL')}>Vật tư</option>
              <option value="TOOL" disabled={!availableStockTypes.has('TOOL')}>{availableStockTypes.has('TOOL') ? 'Công cụ dụng cụ' : 'Công cụ dụng cụ · Chưa có giao dịch mẫu'}</option>
              <option value="RECOVERED" disabled={!availableStockTypes.has('RECOVERED')}>{availableStockTypes.has('RECOVERED') ? 'Vật tư thu hồi' : 'Vật tư thu hồi · Chưa có giao dịch mẫu'}</option>
            </select>
          </JournalField>
          <JournalField label="Loại nghiệp vụ">
            <select value={operationType} onChange={(event) => setOperationType(event.target.value as JournalOperationType)} aria-label="Loại nghiệp vụ">
              <option value="all">Tất cả nghiệp vụ</option>
              {(Object.entries(operationLabels) as Array<[StockTransaction['operationType'], string]>).map(([value, label]) => (
                <option key={value} value={value} disabled={!availableOperations.has(value)}>{label}</option>
              ))}
            </select>
          </JournalField>
          <JournalField label="Mã lô">
            <input value={lotCode} onChange={(event) => setLotCode(event.target.value)} placeholder={hasLotData ? 'Nhập mã lô' : 'Chưa có mã lô trong dữ liệu mẫu'} aria-label="Mã lô" disabled={!hasLotData} />
          </JournalField>
          <JournalField label="Mã công trình / SPCT">
            <input value={projectCode} onChange={(event) => setProjectCode(event.target.value)} placeholder="Nhập mã công trình hoặc SPCT" aria-label="Mã công trình" />
          </JournalField>
          <div className="journal-filter-actions">
            <span>{activeFilterCount ? `${activeFilterCount} bộ lọc đang dùng` : 'Chưa áp dụng bộ lọc'}</span>
            <button type="button" className="btn btn-secondary" onClick={clearFilters} disabled={activeFilterCount === 0}>Xóa lọc</button>
          </div>
        </div>
        {invalidPeriod && <div className="journal-validation" role="alert">Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.</div>}
        <div className="journal-result-summary">Hiển thị {records.length} / {journalRecords.length} dòng giao dịch mẫu. Dấu “—” là trường chưa có trong dữ liệu nguồn; trạng thái và người ghi chưa được xác nhận.</div>
        <DataTable
          headers={['Ngày CT', 'Số CT', 'Chiều', 'Loại nghiệp vụ', 'Diễn giải', 'Mã VT', 'Tên VT', 'ĐVT', 'Mã lô', 'Kho', 'Mã KH / Đối tượng', 'Mã SPCT', 'Mã HĐ', 'Mã BP', 'SL nhập', 'SL xuất', 'Trạng thái']}
          rows={rows}
          emptyMessage={invalidPeriod ? 'Khoảng ngày không hợp lệ.' : 'Không có giao dịch phù hợp với bộ lọc.'}
        />
        <Pagination count={records.length} />
      </section>

      {selectedRecord && (
        <div className="modal-backdrop" onMouseDown={() => setSelectedRecord(null)}>
          <div className="modal voucher-modal" role="dialog" aria-modal="true" aria-label={`Chi tiết dòng nhật ký ${selectedRecord.transaction.voucher} ${selectedRecord.transaction.materialCode}`} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setSelectedRecord(null)} aria-label="Đóng"><AppIcon name="close" /></button>
            <div className="detail-head">
              <div><span>Chi tiết dòng nhật ký · dữ liệu mẫu</span><b>{selectedRecord.transaction.voucher}</b></div>
              <Badge tone="gray">Chưa có trạng thái nguồn</Badge>
            </div>
            <div className="info-grid">
              <div><span>Số chứng từ</span><b>{selectedRecord.transaction.voucher}</b></div>
              <div><span>Ngày chứng từ</span><b>{selectedRecord.transaction.date}</b></div>
              <div><span>Chiều giao dịch</span><b>{selectedRecord.transaction.type === 'in' ? 'Nhập' : 'Xuất'}</b></div>
              <div><span>Loại nghiệp vụ mẫu</span><b>{operationLabels[selectedRecord.transaction.operationType]}</b></div>
              <div><span>Mã vật tư</span><b>{selectedRecord.transaction.materialCode}</b></div>
              <div><span>Tên vật tư</span><b>{selectedRecord.materialName}</b></div>
              <div><span>Số lượng</span><b>{selectedRecord.transaction.quantity} {selectedRecord.unit}</b></div>
              <div><span>Đơn giá</span><b>{formatMoney(selectedRecord.transaction.unitPrice)}</b></div>
              <div><span>Chi phí nhập</span><b>{selectedRecord.transaction.cost === undefined ? 'Không áp dụng' : formatMoney(selectedRecord.transaction.cost)}</b></div>
              <div><span>Thành tiền</span><b>{formatMoney(selectedRecord.transaction.amount)}</b></div>
              <div><span>Mã lô</span><b>{selectedRecord.transaction.lotCode || '—'}</b></div>
              <div><span>Kho</span><b>{selectedRecord.transaction.warehouse}</b></div>
              <div><span>Loại tồn</span><b>{selectedRecord.transaction.stockType === 'MATERIAL' ? 'Vật tư' : selectedRecord.transaction.stockType === 'TOOL' ? 'Công cụ dụng cụ' : 'Vật tư thu hồi'}</b></div>
              <div><span>Đối tượng</span><b>{selectedRecord.transaction.partner || '—'}</b></div>
              <div><span>Mã SPCT</span><b>{selectedRecord.transaction.spctCode || '—'}</b></div>
              <div><span>Mã HĐ</span><b>{selectedRecord.transaction.contractCode || '—'}</b></div>
              <div><span>Mã BP</span><b>{selectedRecord.transaction.departmentCode || '—'}</b></div>
              <div><span>Người ghi</span><b>—</b></div>
              <div><span>Trạng thái</span><b>—</b></div>
              <div><span>Diễn giải</span><b>{selectedRecord.transaction.description}</b></div>
            </div>
            <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={() => setSelectedRecord(null)}>Đóng</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
