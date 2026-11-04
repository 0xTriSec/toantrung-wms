import { Link, useParams } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { Badge, DataTable, PageHeader, SearchBox } from './components';
import { useState } from 'react';

const materialNames: Record<string, string> = {
  N_A35: 'Bộ xử lý Colorlight A35',
  N_A500_1: 'Máy xử lý dữ liệu Colorlight A500',
  N_KLS2C_5: 'Bộ xử lý KOMMANDER KLS2C_5',
  N_Q5PO_11: 'Module Q5 Pro outdoor đợt 11',
  N_G616_4: 'Card G616 đợt 4',
};

export default function MaterialDetailPage() {
  const { materialCode = 'N_KLS2C_5' } = useParams();
  const [query, setQuery] = useState('');
  const name = materialNames[materialCode] ?? 'Vật tư tồn kho';
  const lotRows = [
    ['MFKP1260105', '01/02/2026', '18 Bộ', '17 Bộ', '1 Bộ', 'BG 17.02.2026', <Badge tone="green">Còn tồn</Badge>],
  ].filter((row) => row.join(' ').toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));

  return (
    <>
      <PageHeader
        breadcrumb={`Tồn kho / Kho công ty / ${materialCode}`}
        title={name}
        description={`Mã vật tư: ${materialCode} · Nhóm Bộ xử lý`}
        action={<Link className="btn btn-secondary" to={ROUTES.inventoryStockCard}>Xem thẻ kho</Link>}
      />
      <div className="summary-strip">
        <div><span>Tồn cuối</span><b>1 <small>Bộ</small></b></div>
        <div><span>Thực kiểm</span><b>1 <small>Bộ</small></b></div>
        <div><span>Mã kho</span><b>KCTY</b></div>
        <div><span>Đối chiếu</span><Badge tone="green">Khớp sổ sách</Badge></div>
      </div>
      <section className="card">
        <div className="tabs">
          <button type="button">Thông tin vật tư</button>
          <button type="button" className="active">Các lô tồn kho <em>1</em></button>
          <button type="button">Lịch sử giao dịch</button>
          <button type="button">Truy vết công trình</button>
        </div>
        <div className="tab-tools">
          <div><div className="card-title">Danh sách lô còn tồn</div><div className="card-subtitle">Mã lô được quản lý độc lập theo từng lần nhập</div></div>
          <SearchBox value={query} onChange={setQuery} placeholder="Tìm mã lô..." />
        </div>
        <DataTable headers={['Mã lô', 'Ngày nhập', 'SL nhập', 'Đã xuất', 'Còn lại', 'Công trình liên quan', 'Trạng thái']} rows={lotRows} />
      </section>
    </>
  );
}

