import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { getMaterial, getTransactions, getVariance } from './inventoryData';
import { Badge, DataTable, PageHeader, SearchBox } from './components';

type DetailTab = 'info' | 'lots' | 'history' | 'projects';

function toIsoDate(value: string): string {
  const [day, month, year] = value.split('/');
  return `${year}-${month}-${day}`;
}

export default function MaterialDetailPage() {
  const { materialCode = '' } = useParams();
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const [query, setQuery] = useState('');
  const decodedCode = decodeURIComponent(materialCode);
  const material = getMaterial(decodedCode);

  const transactions = useMemo(
    () => material ? [...getTransactions(material.code)].sort((a, b) => toIsoDate(b.date).localeCompare(toIsoDate(a.date))) : [],
    [material],
  );

  if (!material) {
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
  const projectTransactions = transactions.filter((transaction) => transaction.projectCode);

  const historyRows = transactions.map((transaction) => [
    transaction.date,
    transaction.voucher,
    <span className={`type ${transaction.type}`}>{transaction.type === 'in' ? 'Nhập kho' : 'Xuất kho'}</span>,
    transaction.warehouse,
    transaction.projectCode || '—',
    transaction.type === 'in' ? <b className="positive">+{transaction.quantity}</b> : '—',
    transaction.type === 'out' ? <b className="negative">−{transaction.quantity}</b> : '—',
    transaction.description,
  ]);

  const projectRows = projectTransactions.map((transaction) => [
    transaction.projectCode,
    transaction.voucher,
    transaction.date,
    transaction.partner || '—',
    <b className="negative">−{transaction.quantity}</b>,
    transaction.description,
  ]);

  return (
    <div className="inventory-page">
      <PageHeader
        breadcrumb={`Tồn kho / ${material.warehouse} / ${material.code}`}
        title={material.name}
        description={`Mã vật tư: ${material.code} · Nhóm: ${material.category}`}
        action={<Link className="btn btn-secondary" to={`${ROUTES.inventoryStockCard}?material=${encodeURIComponent(material.code)}`}>Xem thẻ kho</Link>}
      />
      <div className="summary-strip">
        <div><span>Tồn đầu</span><b>{material.opening} <small>{material.unit}</small></b></div>
        <div><span>Tổng nhập / xuất</span><b>{material.inbound ?? '—'} / {material.outbound ?? '—'} <small>{material.unit}</small></b></div>
        <div><span>Tồn cuối / thực kiểm</span><b>{material.closing} / {material.counted ?? '—'} <small>{material.unit}</small></b></div>
        <div><span>Đối chiếu</span>{reconciliation}</div>
      </div>
      {material.note && <div className="inventory-note"><b>Ghi chú kiểm kho:</b><span>{material.note}</span></div>}
      <section className="card">
        <div className="tabs" role="tablist" aria-label="Chi tiết vật tư">
          <button type="button" role="tab" aria-selected={activeTab === 'info'} className={activeTab === 'info' ? 'active' : ''} onClick={() => setActiveTab('info')}>Thông tin vật tư</button>
          <button type="button" role="tab" aria-selected={activeTab === 'lots'} className={activeTab === 'lots' ? 'active' : ''} onClick={() => setActiveTab('lots')}>Các lô tồn kho <em>0</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Lịch sử giao dịch <em>{transactions.length}</em></button>
          <button type="button" role="tab" aria-selected={activeTab === 'projects'} className={activeTab === 'projects' ? 'active' : ''} onClick={() => setActiveTab('projects')}>Truy vết công trình <em>{projectTransactions.length}</em></button>
        </div>

        {activeTab === 'info' && (
          <div className="detail-info">
            <div><span>Mã vật tư</span><b>{material.code}</b></div>
            <div><span>Nhóm vật tư</span><b>{material.category}</b></div>
            <div><span>Kho</span><b>{material.warehouse}</b></div>
            <div><span>Đơn vị tính</span><b>{material.unit}</b></div>
            <div><span>Dữ liệu giao dịch mẫu</span><b>{transactions.length} dòng</b></div>
            <div><span>Trạng thái đối chiếu</span>{reconciliation}</div>
          </div>
        )}

        {activeTab === 'lots' && (
          <>
            <div className="tab-tools">
              <div>
                <div className="card-title">Danh sách lô còn tồn</div>
                <div className="card-subtitle">File nguồn hiện chưa có giá trị tại cột Mã lô</div>
              </div>
              <SearchBox value={query} onChange={setQuery} placeholder="Tìm mã lô..." />
            </div>
            <DataTable
              headers={['Mã lô', 'Ngày nhập', 'SL nhập', 'Đã xuất', 'Còn lại', 'Công trình liên quan', 'Trạng thái']}
              rows={[]}
              emptyMessage={query ? 'Không tìm thấy mã lô phù hợp.' : 'Chưa có dữ liệu mã lô trong bảng kê nhập kho.'}
            />
          </>
        )}

        {activeTab === 'history' && (
          <>
            <div className="tab-tools"><div><div className="card-title">Lịch sử nhập – xuất</div><div className="card-subtitle">Dữ liệu mock được chuẩn hóa từ bảng kê nguồn</div></div></div>
            <DataTable
              headers={['Ngày', 'Số CT', 'Loại', 'Kho', 'Mã công trình', 'SL nhập', 'SL xuất', 'Diễn giải']}
              rows={historyRows}
              emptyMessage="Chưa có giao dịch mẫu của vật tư này."
            />
          </>
        )}

        {activeTab === 'projects' && (
          <>
            <div className="tab-tools"><div><div className="card-title">Công trình đã nhận vật tư</div><div className="card-subtitle">Chỉ hiển thị giao dịch xuất có mã công trình</div></div></div>
            <DataTable
              headers={['Mã công trình', 'Số CT', 'Ngày xuất', 'Đối tượng', 'SL xuất', 'Diễn giải']}
              rows={projectRows}
              emptyMessage="Chưa có thông tin truy vết công trình trong dữ liệu mẫu."
            />
          </>
        )}
      </section>
    </div>
  );
}
