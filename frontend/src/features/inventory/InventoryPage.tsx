import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { Badge, DataTable, FilterSelect, PageHeader, Pagination, SearchBox, SourceBanner } from './components';

export type InventoryView = 'materials' | 'lots' | 'finished' | 'recovered';

interface InventoryRecord {
  searchText: string;
  warehouse: string;
  materialCode?: string;
  cells: ReactNode[];
}

const viewConfig: Record<InventoryView, {
  title: string;
  description: string;
  sourceCode: string;
  sourceName: string;
  sourceDescription: string;
  placeholder: string;
  headers: string[];
  records: InventoryRecord[];
}> = {
  materials: {
    title: 'Tồn kho theo mã vật tư',
    description: 'Mỗi dòng là một mã vật tư, tổng hợp số lượng từ tất cả mã lô trong kho',
    sourceCode: 'KCTY',
    sourceName: 'Kho công ty',
    sourceDescription: 'Tồn thực tế ghi nhận độc lập trên WMS · Không đồng bộ với Asia',
    placeholder: 'Tìm mã hoặc tên vật tư...',
    headers: ['STT', 'Mã vật tư', 'Tên vật tư', 'Nhóm', 'ĐVT', 'Số mã lô', 'Tồn trên web', 'Thực kiểm', 'Kho', 'Đối chiếu'],
    records: [
      { searchText: 'N_A35 Bộ xử lý Colorlight A35 Bộ xử lý', warehouse: 'KCTY', materialCode: 'N_A35', cells: ['01', 'N_A35', 'Bộ xử lý Colorlight A35', 'Bộ xử lý', 'Bộ', '1', <b>1</b>, '1', 'KCTY', <Badge tone="green">Khớp</Badge>] },
      { searchText: 'N_A500_1 Máy xử lý dữ liệu Colorlight A500 Bộ xử lý', warehouse: 'KCTY', materialCode: 'N_A500_1', cells: ['02', 'N_A500_1', 'Máy xử lý dữ liệu Colorlight A500', 'Bộ xử lý', 'Bộ', '1', <b>1</b>, '1', 'KCTY', <Badge tone="green">Khớp</Badge>] },
      { searchText: 'N_KLS2C_5 Bộ xử lý KOMMANDER KLS2C_5 Bộ xử lý', warehouse: 'KCTY', materialCode: 'N_KLS2C_5', cells: ['03', 'N_KLS2C_5', 'Bộ xử lý KOMMANDER KLS2C_5', 'Bộ xử lý', 'Bộ', '1', <b>1</b>, '1', 'KCTY', <Badge tone="green">Khớp</Badge>] },
      { searchText: 'N_Q5PO_11 Module Q5 Pro outdoor đợt 11 Module', warehouse: 'KCTY', materialCode: 'N_Q5PO_11', cells: ['04', 'N_Q5PO_11', 'Module Q5 Pro outdoor đợt 11', 'Module', 'Cái', '2', <b>121</b>, '120', 'KCTY', <Badge tone="orange">Lệch −1</Badge>] },
      { searchText: 'N_G616_4 Card G616 đợt 4 Card', warehouse: 'KCTY', materialCode: 'N_G616_4', cells: ['05', 'N_G616_4', 'Card G616 đợt 4', 'Card', 'Cái', '2', <b>8</b>, '8', 'KCTY', <Badge tone="green">Khớp</Badge>] },
    ],
  },
  lots: {
    title: 'Tồn kho theo mã lô',
    description: 'Theo dõi số lượng nhập, xuất và thực kiểm của từng mã lô',
    sourceCode: 'LÔ',
    sourceName: 'Chi tiết mã lô',
    sourceDescription: 'Một mã vật tư có thể có nhiều mã lô',
    placeholder: 'Tìm mã vật tư, tên hoặc mã lô...',
    headers: ['Mã lô', 'Mã vật tư', 'Tên vật tư', 'ĐVT', 'Kho', 'SL nhập', 'SL xuất', 'Tồn web', 'Thực kiểm', 'Đối chiếu'],
    records: [
      { searchText: 'MFZFW8091 N_Q5PO_11 Module Q5 Pro out 11', warehouse: 'KCTY', cells: ['MFZFW8091', 'N_Q5PO_11', 'Module Q5 Pro out_11', 'Cái', 'KCTY', '121', '120', '1', '1', <Badge tone="green">Khớp</Badge>] },
      { searchText: 'MFKP1260105 N_G616_4 Card G616 đợt 4', warehouse: 'KCTY', cells: ['MFKP1260105', 'N_G616_4', 'Card G616 đợt 4', 'Cái', 'KCTY', '8', '4', '4', '4', <Badge tone="green">Khớp</Badge>] },
      { searchText: 'MFKP2H260204 N_KP2H_4 Bộ xử lý KP2H 4', warehouse: 'KCTY', cells: ['MFKP2H260204', 'N_KP2H_4', 'Bộ xử lý KP2H_4', 'Cái', 'KCTY', '5', '1', '4', '4', <Badge tone="green">Khớp</Badge>] },
    ],
  },
  finished: {
    title: 'Tồn thành phẩm',
    description: 'Thành phẩm hoàn thành đang lưu tại kho KHOTP',
    sourceCode: 'TP',
    sourceName: 'Kho thành phẩm',
    sourceDescription: 'Thành phẩm được quản lý theo hợp đồng hoặc báo giá',
    placeholder: 'Tìm mã hoặc tên thành phẩm...',
    headers: ['Mã thành phẩm', 'Tên thành phẩm', 'Mã lô', 'ĐVT', 'Kho', 'Tồn web', 'Thực kiểm', 'Trạng thái kiểm kê'],
    records: [
      { searchText: '20712/2025/HĐCCTB Bảng LED xe du lịch MFTP260101', warehouse: 'KHOTP', cells: ['20712/2025/HĐCCTB', 'Bảng LED xe du lịch', 'MFTP260101', 'Bộ', 'KHOTP', '1', '1', <Badge tone="green">Đã kiểm kê</Badge>] },
      { searchText: 'BG 17.02.2026 Gói kéo dây mạng MFTP260206', warehouse: 'KHOTP', cells: ['BG 17.02.2026', 'Gói kéo dây mạng', 'MFTP260206', 'Gói', 'KHOTP', '1', '1', <Badge tone="green">Đã kiểm kê</Badge>] },
      { searchText: '03103/2026/HĐCCTB Bảng điện tử P5 MFTP260327', warehouse: 'KHOTP', cells: ['03103/2026/HĐCCTB', 'Bảng điện tử P5', 'MFTP260327', 'Bộ', 'KHOTP', '1', '1', <Badge tone="green">Đã kiểm kê</Badge>] },
    ],
  },
  recovered: {
    title: 'Tồn kho thu hồi',
    description: 'Vật tư thu hồi từ công trình, quản lý riêng tại kho THUHOI',
    sourceCode: 'TH',
    sourceName: 'Kho thu hồi',
    sourceDescription: 'Chỉ hiển thị mã vật tư thu hồi bắt đầu bằng R_',
    placeholder: 'Tìm mã, tên hoặc mã lô thu hồi...',
    headers: ['Mã vật tư', 'Tên vật tư', 'Mã lô', 'ĐVT', 'Kho', 'Tồn web', 'Công trình nguồn', 'Tình trạng', 'Ghi chú'],
    records: [
      { searchText: 'R_RV908V32_2 Card RV908V32 MFRV3260924 dùng được', warehouse: 'THUHOI', cells: ['R_RV908V32_2', 'Card RV908V32_2', 'MFRV3260924', 'Cái', 'THUHOI', '26', '22512/2025/HĐCCTB', <Badge tone="green">Dùng được</Badge>, 'V32: 19 cái; M32: 10 cái'] },
      { searchText: 'R_P10DIP_1 Module P10 bóng DIP outdoor MFP10D240916 cần sửa', warehouse: 'THUHOI', cells: ['R_P10DIP_1', 'Module P10 bóng DIP outdoor', 'MFP10D240916', 'Cái', 'THUHOI', '15', 'BG 17.02.2026', <Badge tone="orange">Cần sửa</Badge>, 'Bể mặt nạ, dùng cho bảng gắn mica'] },
      { searchText: 'R_Q2.5PI_8 Module Q2.5 Pro đợt 8 MFRQ25260118 dùng được', warehouse: 'THUHOI', cells: ['R_Q2.5PI_8', 'Module Q2.5 Pro đợt 8', 'MFRQ25260118', 'Cái', 'THUHOI', '2', '22512/2025/HĐCCTB', <Badge tone="green">Dùng được</Badge>, 'Đã kiểm tra nguồn'] },
      { searchText: 'R_Q2HI_DEMO Module Q2H indoor DEMO MFQ2H260318 loại bỏ', warehouse: 'THUHOI', cells: ['R_Q2HI_DEMO', 'Module Q2H indoor DEMO', 'MFQ2H260318', 'Cái', 'THUHOI', '37', 'BGSC 01.01.2026', <Badge tone="red">Loại bỏ</Badge>, '7 cái lỗi điểm ảnh'] },
    ],
  },
};

export default function InventoryPage({ view }: { view: InventoryView }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [warehouse, setWarehouse] = useState('all');
  const config = viewConfig[view];
  const records = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('vi');
    return config.records.filter((record) => (
      (warehouse === 'all' || record.warehouse === warehouse)
      && (!normalizedQuery || record.searchText.toLocaleLowerCase('vi').includes(normalizedQuery))
    ));
  }, [config.records, query, warehouse]);

  const rows = records.map((record) => {
    if (!record.materialCode) return record.cells;
    const cells = [...record.cells];
    cells[1] = (
      <button
        type="button"
        className="table-link"
        onClick={() => navigate(ROUTES.inventoryMaterialDetail.replace(':materialCode', record.materialCode!))}
      >
        {record.materialCode}
      </button>
    );
    return cells;
  });

  return (
    <>
      <PageHeader
        breadcrumb={`Tồn kho / ${config.title}`}
        title={config.title}
        description={config.description}
        action={<button type="button" className="btn btn-secondary">Xuất báo cáo</button>}
      />
      <SourceBanner code={config.sourceCode} name={config.sourceName} description={config.sourceDescription} />
      <section className="card table-card">
        <div className="filters">
          <SearchBox value={query} onChange={setQuery} placeholder={config.placeholder} />
          <FilterSelect
            label="Kho"
            value={warehouse}
            onChange={setWarehouse}
            options={[
              { value: 'all', label: 'Tất cả kho' },
              { value: 'KCTY', label: 'KCTY · Kho công ty' },
              { value: 'KHOTP', label: 'KHOTP · Kho thành phẩm' },
              { value: 'THUHOI', label: 'THUHOI · Kho thu hồi' },
            ]}
          />
        </div>
        <DataTable headers={config.headers} rows={rows} />
        <Pagination count={records.length} />
      </section>
    </>
  );
}

