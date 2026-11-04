import { useState } from 'react';
import { AppIcon } from '../../components/layout/AppIcon';
import { Badge, DataTable, FilterSelect, PageHeader } from './components';

export default function StockCardPage() {
  const [material, setMaterial] = useState('N_Q5PO_11');
  const [warehouse, setWarehouse] = useState('KCTY');
  const [voucher, setVoucher] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Thẻ kho" description="Nhật ký nhập – xuất chi tiết của từng mã vật tư và mã lô" />
      <section className="card ledger">
        <div className="ledger-filters">
          <div className="filter-field">
            <span>Mã vật tư</span>
            <FilterSelect
              label="Mã vật tư"
              value={material}
              onChange={setMaterial}
              options={[{ value: 'N_Q5PO_11', label: 'N_Q5PO_11 — Module Q5 Pro out_11' }, { value: 'N_G616_4', label: 'N_G616_4 — Card G616 đợt 4' }]}
            />
          </div>
          <div className="filter-field"><span>Mã lô</span><div className="readonly-field">MFZFW8091</div></div>
          <div className="filter-field">
            <span>Kho</span>
            <FilterSelect label="Kho" value={warehouse} onChange={setWarehouse} options={[{ value: 'KCTY', label: 'KCTY · Kho công ty' }, { value: 'KHOTP', label: 'KHOTP · Kho thành phẩm' }]} />
          </div>
          <button type="button" className="btn btn-secondary">Áp dụng</button>
        </div>
        <div className="balance-row">
          <div><span>Tồn đầu kỳ</span><b>0 Cái</b></div>
          <div><span>Tổng nhập</span><b className="positive">+121 Cái</b></div>
          <div><span>Tổng xuất</span><b className="negative">−120 Cái</b></div>
          <div><span>Tồn cuối kỳ</span><b>1 Cái</b></div>
        </div>
        <DataTable
          headers={['Ngày', 'Số CT', 'Loại', 'Kho', 'Mã công trình', 'SL nhập', 'SL xuất', 'Tồn sau giao dịch', 'Diễn giải']}
          rows={[
            ['02/01/2026', <button className="table-link" type="button" onClick={() => setVoucher('MH2601008')}>MH2601008</button>, <span className="type in">Nhập kho</span>, warehouse, '—', <b className="positive">+121</b>, '—', '121', 'Nhập Module Q5 Pro outdoor'],
            ['05/01/2026', <button className="table-link" type="button" onClick={() => setVoucher('PXK2601001')}>PXK2601001</button>, <span className="type out">Xuất kho</span>, warehouse, '22512/2025/HĐCCTB', '—', <b className="negative">−120</b>, '1', 'MHL Q5 Outdoor · Tiệm Vàng Kim Ngọc Ý'],
          ]}
        />
      </section>

      {voucher && (
        <div className="modal-backdrop" onMouseDown={() => setVoucher(null)}>
          <div className="modal voucher-modal" role="dialog" aria-modal="true" aria-label={`Chi tiết chứng từ ${voucher}`} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setVoucher(null)} aria-label="Đóng"><AppIcon name="close" /></button>
            <div className="detail-head"><div><span>Chi tiết chứng từ</span><b>{voucher}</b></div><Badge tone="green">Đã ghi nhận</Badge></div>
            <div className="info-grid">
              <div><span>Loại phiếu</span><b>{voucher.startsWith('PX') ? 'Xuất công trình' : 'Mua hàng'}</b></div>
              <div><span>Mã công trình</span><b>{voucher.startsWith('PX') ? '22512/2025/HĐCCTB' : '—'}</b></div>
              <div><span>Đối tượng</span><b>{voucher.startsWith('PX') ? 'B00916 · Tiệm Vàng Kim Ngọc Ý' : 'M00325 · Nhà cung cấp'}</b></div>
              <div><span>Kho</span><b>{warehouse}</b></div>
            </div>
            <DataTable
              headers={['Mã VT', 'Tên vật tư', 'Loại vật tư', 'Mã lô', 'ĐVT', 'Số lượng']}
              rows={[[material, 'Module Q5 Pro out_11', 'Module', 'MFZFW8091', 'Cái', voucher.startsWith('PX') ? '120' : '121']]}
            />
            <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={() => setVoucher(null)}>Đóng</button></div>
          </div>
        </div>
      )}
    </>
  );
}

