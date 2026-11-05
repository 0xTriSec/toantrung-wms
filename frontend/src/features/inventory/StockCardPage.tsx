import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppIcon } from '../../components/layout/AppIcon';
import {
  finishedInventoryMaterials,
  getMaterial,
  getTransactions,
  inventoryAsOf,
  inventoryMaterials,
  recoveredMaterials,
  type StockTransaction,
} from './inventoryData';
import { Badge, DataTable, FilterSelect, PageHeader } from './components';

interface LedgerRow {
  transaction: StockTransaction;
  balance: number;
}

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
}

function sortByDocumentDate(transactions: StockTransaction[]) {
  return [...transactions].sort((a, b) => toIsoDate(a.date).localeCompare(toIsoDate(b.date)));
}

export default function StockCardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCode = searchParams.get('material');
  const initialCode = requestedCode && getMaterial(requestedCode) ? requestedCode : 'N_A35';
  const [materialCode, setMaterialCode] = useState(initialCode);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [voucher, setVoucher] = useState<StockTransaction | null>(null);
  const material = getMaterial(materialCode) ?? inventoryMaterials[0];
  const invalidPeriod = Boolean(from && to && from > to);
  const allTransactions = useMemo(() => sortByDocumentDate(getTransactions(material.code)), [material.code]);

  const ledger = useMemo(() => {
    let balance = material.opening;
    let opening = material.opening;
    let inbound = 0;
    let outbound = 0;
    const rows: LedgerRow[] = [];

    if (invalidPeriod) return { opening, inbound, outbound, closing: opening, rows };

    for (const transaction of allTransactions) {
      const date = toIsoDate(transaction.date);
      if (from && date < from) {
        balance += transaction.type === 'in' ? transaction.quantity : -transaction.quantity;
        opening = balance;
        continue;
      }
      if (to && date > to) break;

      balance += transaction.type === 'in' ? transaction.quantity : -transaction.quantity;
      if (transaction.type === 'in') inbound += transaction.quantity;
      else outbound += transaction.quantity;
      rows.push({ transaction, balance });
    }
    return { opening, inbound, outbound, closing: balance, rows };
  }, [allTransactions, from, invalidPeriod, material.opening, to]);

  const handleMaterialChange = (code: string) => {
    setMaterialCode(code);
    setSearchParams({ material: code });
  };

  const clearPeriod = () => {
    setFrom('');
    setTo('');
  };

  const transactionRows = ledger.rows.map(({ transaction, balance }) => [
    transaction.date,
    <button className="table-link" type="button" onClick={() => setVoucher(transaction)}>{transaction.voucher}</button>,
    <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập kho' : 'Xuất kho'}</span>,
    transaction.warehouse,
    transaction.projectCode || '—',
    transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
    transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
    balance,
    transaction.description,
  ]);

  const materialOptions = [...inventoryMaterials, ...finishedInventoryMaterials, ...recoveredMaterials]
    .map((item) => ({ value: item.code, label: `${item.code} — ${item.name}` }));

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb="Tồn kho / Thẻ kho"
        title="Thẻ kho"
        description={`Biến động nhập – xuất của từng mã vật tư đến ngày ${inventoryAsOf}`}
        action={<span className="journal-mode">Dữ liệu mock</span>}
      />
      <section className="card ledger">
        <div className="ledger-filters">
          <div className="filter-field filter-field-wide">
            <span>Mã vật tư</span>
            <FilterSelect label="Mã vật tư" value={material.code} onChange={handleMaterialChange} options={materialOptions} />
          </div>
          <div className="filter-field"><span>Mã lô</span><div className="readonly-field">Chưa có trong file nguồn</div></div>
          <div className="filter-field"><span>Kho</span><div className="readonly-field">{material.warehouse}</div></div>
          <div className="filter-field"><span>Từ ngày</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Từ ngày thẻ kho" /></div>
          <div className="filter-field"><span>Đến ngày</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Đến ngày thẻ kho" /></div>
          <div className="filter-field"><span>Đơn vị tính</span><div className="readonly-field">{material.unit}</div></div>
          <div className="ledger-actions"><button type="button" className="btn btn-secondary" onClick={clearPeriod} disabled={!from && !to}>Xóa khoảng ngày</button></div>
        </div>
        {invalidPeriod && <div className="journal-validation" role="alert">Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.</div>}
        <div className="balance-row">
          <div><span>Tồn đầu kỳ</span><b>{ledger.opening} {material.unit}</b></div>
          <div><span>Tổng nhập</span><b className="positive">+{ledger.inbound} {material.unit}</b></div>
          <div><span>Tổng xuất</span><b className="negative">−{ledger.outbound} {material.unit}</b></div>
          <div><span>Tồn cuối kỳ</span><b>{ledger.closing} {material.unit}</b></div>
        </div>
        <DataTable
          headers={['Ngày', 'Số CT', 'Loại', 'Kho', 'Mã công trình', 'SL nhập', 'SL xuất', 'Tồn sau giao dịch', 'Diễn giải']}
          rows={transactionRows}
          emptyMessage={invalidPeriod ? 'Khoảng ngày không hợp lệ.' : 'Chưa có giao dịch của vật tư này trong khoảng thời gian đã chọn.'}
        />
      </section>

      {voucher && (
        <div className="modal-backdrop" onMouseDown={() => setVoucher(null)}>
          <div className="modal voucher-modal" role="dialog" aria-modal="true" aria-label={`Chi tiết chứng từ ${voucher.voucher}`} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setVoucher(null)} aria-label="Đóng"><AppIcon name="close" /></button>
            <div className="detail-head"><div><span>Chi tiết chứng từ · dữ liệu mock</span><b>{voucher.voucher}</b></div><Badge tone="green">Đã ghi sổ</Badge></div>
            <div className="info-grid">
              <div><span>Loại phiếu</span><b>{voucher.type === 'out' ? 'Xuất kho' : 'Nhập kho'}</b></div>
              <div><span>Ngày chứng từ</span><b>{voucher.date}</b></div>
              <div><span>Mã công trình</span><b>{voucher.projectCode || '—'}</b></div>
              <div><span>Đối tượng</span><b>{voucher.partner || '—'}</b></div>
              <div><span>Kho</span><b>{voucher.warehouse}</b></div>
              <div><span>Diễn giải</span><b>{voucher.description}</b></div>
            </div>
            <DataTable
              headers={['Mã VT', 'Tên vật tư', 'Nhóm vật tư', 'Mã lô', 'ĐVT', 'Số lượng']}
              rows={[[material.code, material.name, material.category, '—', material.unit, voucher.quantity]]}
            />
            <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={() => setVoucher(null)}>Đóng</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
