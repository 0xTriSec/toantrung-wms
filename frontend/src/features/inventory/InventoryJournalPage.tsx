import { useMemo, useState, type ReactNode } from 'react';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox } from './components';

interface JournalRecord {
  searchText: string;
  warehouse: string;
  type: 'in' | 'out';
  cells: ReactNode[];
}

const journalRecords: JournalRecord[] = [
  {
    searchText: 'MH2610205 USB3.0 USB 3.0 LAN UG MFUSB261012 M00200 20410/2026/LSX',
    warehouse: 'KCTY',
    type: 'in',
    cells: ['12/10/2026', <b className="link">MH2610205</b>, <span className="type in">Nhập</span>, 'USB làm công trình MHL P2', 'USB3.0', 'USB 3.0 LAN UG', 'Cái', 'MFUSB261012', 'KCTY', 'M00200 · Nhà cung cấp', '20410/2026/LSX', <b className="positive">1</b>, '—', '1'],
  },
  {
    searchText: 'PNK2602012 BG 17.02.2026 Kéo dây mạng MFKD260206 B00807',
    warehouse: 'KHOTP',
    type: 'in',
    cells: ['06/02/2026', <b className="link">PNK2602012</b>, <span className="type in">Nhập</span>, 'Kéo dây mạng BG 17.02.2026', 'BG 17.02.2026', 'Kéo dây mạng', 'Gói', 'MFKD260206', 'KHOTP', 'B00807 · Đối tượng giao', 'BG 17.02.2026', <b className="positive">1</b>, '—', '1'],
  },
  {
    searchText: 'PXK2601001 N_Q5PO_11 Module Q5 Pro out 11 MFZFW8091 B00916 22512/2025/HĐCCTB',
    warehouse: 'KCTY',
    type: 'out',
    cells: ['05/01/2026', <b className="link">PXK2601001</b>, <span className="type out">Xuất</span>, 'Xuất VT MHL Q5 Outdoor', 'N_Q5PO_11', 'Module Q5 Pro out_11', 'Cái', 'MFZFW8091', 'KCTY', 'B00916 · Tiệm Vàng Kim Ngọc Ý', '22512/2025/HĐCCTB', '—', <b className="negative">120</b>, '1'],
  },
  {
    searchText: 'BH2602023 20712/2025/HĐCCTB Bảng LED xe du lịch MFKP1260105 B00902 SMILE VIỆT',
    warehouse: 'KHOTP',
    type: 'out',
    cells: ['01/01/2026', <b className="link">BH2602023</b>, <span className="type out">Xuất</span>, '6 bảng LED xe du lịch', '20712/2025/HĐCCTB', 'Bảng LED xe du lịch', 'Bộ', 'MFKP1260105', 'KHOTP', 'B00902 · SMILE VIỆT', '20712/2025/HĐCCTB', '—', <b className="negative">1</b>, '0'],
  },
];

export default function InventoryJournalPage() {
  const [query, setQuery] = useState('');
  const [warehouse, setWarehouse] = useState('all');
  const [type, setType] = useState('all');

  const records = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    return journalRecords.filter((record) => (
      (warehouse === 'all' || record.warehouse === warehouse)
      && (type === 'all' || record.type === type)
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [query, type, warehouse]);

  return (
    <>
      <PageHeader
        title="Nhật ký nhập – xuất"
        description="Hợp nhất dữ liệu vận hành từ bảng kê nhập và xuất; cập nhật theo nhật ký kho hằng ngày"
      />
      <section className="card table-card">
        <div className="filters journal-filters">
          <SearchBox value={query} onChange={setQuery} placeholder="Mã vật tư, mã lô, công trình..." />
          <FilterSelect
            label="Kho"
            value={warehouse}
            onChange={setWarehouse}
            options={[{ value: 'all', label: 'Tất cả kho' }, { value: 'KCTY', label: 'KCTY' }, { value: 'KHOTP', label: 'KHOTP' }, { value: 'THUHOI', label: 'THUHOI' }]}
          />
          <FilterSelect
            label="Loại giao dịch"
            value={type}
            onChange={setType}
            options={[{ value: 'all', label: 'Nhập và xuất' }, { value: 'in', label: 'Nhập kho' }, { value: 'out', label: 'Xuất kho' }]}
          />
        </div>
        <DataTable
          headers={['Ngày CT', 'Số CT', 'Loại', 'Diễn giải', 'Mã VT', 'Tên VT', 'ĐVT', 'Mã lô', 'Kho', 'Đối tượng', 'Mã công trình', 'SL nhập', 'SL xuất', 'Tồn web']}
          rows={records.map((record) => record.cells)}
        />
        <Pagination count={records.length} />
      </section>
    </>
  );
}

