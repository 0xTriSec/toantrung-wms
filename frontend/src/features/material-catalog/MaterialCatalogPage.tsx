import { useMemo, useState } from 'react';
import { Alert, Button, Input, Select, Space, Table, Tag, Tooltip } from 'antd';
import type { TableColumnsType } from 'antd';
import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import type { MaterialApi } from './catalogApi';
import { usePermission } from '../auth/AuthContext';
import { useCatalogData } from './useCatalogData';
import { CATALOG_BASE } from './CatalogLayout';

/**
 * Danh mục vật tư đọc từ API BE (Giai đoạn 2, P0.2).
 *
 * Thứ tự cột hiển thị theo file chuẩn BA (DANH MỤC VẬT TƯ.xlsx):
 * LOẠI VẬT TƯ (category) - MÃ VT (code) - TÊN VT (name) - ĐVT (unit) - GHI CHÚ
 * (description), sau đó là TRẠNG THÁI suy ra và THAO TÁC. Cột MÃ SPCT không
 * nằm trong file chuẩn nên chỉ nhập/xem ở form Thêm/Sửa và trang chi tiết.
 *
 * Quy ước trạng thái hiển thị (BA 2026-11-19, FE suy ra, không đổi API/BE):
 * - `isActive = false` -> "Ngưng sử dụng" (BE `is_active = false`).
 * - `isActive = true` + nhóm vật tư thu hồi -> "Vật tư thu hồi".
 * - còn lại (`isActive = true`) -> "Đang sử dụng".
 * Nhóm thu hồi nhận diện theo tên `category` chứa "VẬT TƯ THU HỒI"
 * (dùng chung logic nhóm H ở báo cáo tồn / AI), vì bảng `materials`
 * không có cột trạng thái riêng.
 */
export type MaterialStatusFilter = 'active' | 'recovered' | 'inactive';

const MATERIAL_STATUS_OPTIONS = [
  { value: 'active', label: 'Đang sử dụng' },
  { value: 'recovered', label: 'Vật tư thu hồi' },
  { value: 'inactive', label: 'Ngưng sử dụng' },
] as const;

function isRecoveredMaterialGroup(category?: string | null): boolean {
  const group = String(category ?? '').trim().toUpperCase();
  if (!group) return false;
  return group.includes('VẬT TƯ THU HỒI') || group.includes('VAT TU THU HOI');
}

function resolveMaterialDisplayStatus(item: MaterialApi): MaterialStatusFilter {
  if (!item.isActive) return 'inactive';
  if (isRecoveredMaterialGroup(item.category)) return 'recovered';
  return 'active';
}

const MATERIAL_STATUS_META: Record<MaterialStatusFilter, { label: string; color: string }> = {
  active: { label: 'Đang sử dụng', color: 'success' },
  recovered: { label: 'Vật tư thu hồi', color: 'blue' },
  inactive: { label: 'Ngưng sử dụng', color: 'default' },
};
export default function MaterialCatalogPage() {
  const data = useCatalogData();
  const navigate = useNavigate();
  const canManage = usePermission('catalog:manage');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<MaterialStatusFilter>();
  const [category, setCategory] = useState<string>();

  const groups = useMemo(
    () => [...new Set(data.materials.map((item) => item.category))].sort(),
    [data.materials],
  );

  const rows = data.materials.filter(
    (item) =>
      (status === undefined || resolveMaterialDisplayStatus(item) === status) &&
      (!category || item.category === category) &&
      `${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
  );

  const columns: TableColumnsType<MaterialApi> = [
    { title: 'LOẠI VẬT TƯ', dataIndex: 'category', width: 170 },
    {
      title: 'MÃ VT',
      dataIndex: 'code',
      width: 175,
      render: (code: string) => (
        <Link className="mc-code" to={`${CATALOG_BASE}/materials/${encodeURIComponent(code)}`}>
          {code}
        </Link>
      ),
    },
    { title: 'TÊN VT', dataIndex: 'name', width: 260 },
    { title: 'ĐƠN VỊ TÍNH', dataIndex: 'unit', width: 110 },
    {
      title: 'GHI CHÚ',
      dataIndex: 'description',
      width: 220,
      ellipsis: true,
      render: (value: string | null) => (
        <Tooltip title={value ?? ''}>{value || '—'}</Tooltip>
      ),
    },
    {
      title: 'TRẠNG THÁI',
      width: 150,
      render: (_, item) => {
        const meta = MATERIAL_STATUS_META[resolveMaterialDisplayStatus(item)];
        return (
          <Tag bordered={false} color={meta.color}>
            {meta.label}
          </Tag>
        );
      },
    },
    {
      title: 'THAO TÁC',
      width: 115,
      fixed: 'right',
      render: (_, item) => (
        <Space size={0}>
          <Button
            size="small"
            type="link"
            onClick={() => navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}`)}
          >
            Xem
          </Button>
          {canManage && (
            <Button
              size="small"
              type="link"
              onClick={() => navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}/edit`)}
            >
              Sửa
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <section>
      <div className="mc-head">
        <div>
          <h1>Danh mục vật tư</h1>
          <p className="mc-subtitle">
            Quản lý mã vật tư, đơn vị tính và nhóm vật tư trên một danh mục thống nhất.
          </p>
        </div>
        {canManage && (
          <Button
            className="mc-primary"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate(`${CATALOG_BASE}/new`)}
          >
            Thêm vật tư
          </Button>
        )}
      </div>

      {data.error && (
        <Alert
          showIcon
          type="error"
          message={data.error}
          action={<Button onClick={data.reload}>Thử lại</Button>}
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="mc-card">
        <div className="mc-filters">
          <Input
            className="mc-search"
            allowClear
            prefix={<SearchOutlined style={{ color: '#8098ac' }} />}
            placeholder="Tìm mã hoặc tên vật tư…"
            aria-label="Tìm vật tư"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            allowClear
            aria-label="Trạng thái vật tư"
            placeholder="Trạng thái"
            value={status}
            onChange={setStatus}
            options={[...MATERIAL_STATUS_OPTIONS]}
            style={{ minWidth: 170 }}
          />
          <Select
            allowClear
            showSearch
            aria-label="Loại vật tư"
            placeholder="Loại vật tư"
            value={category}
            onChange={setCategory}
            options={groups.map((group) => ({ value: group, label: group }))}
          />
          <Tooltip title="Tải lại danh mục">
            <Button aria-label="Tải lại danh mục" icon={<ReloadOutlined />} onClick={data.reload} />
          </Tooltip>
        </div>

        <Table<MaterialApi>
          rowKey="id"
          columns={columns}
          loading={data.loading}
          dataSource={rows}
          size="middle"
          scroll={{ x: 1330 }}
          locale={{
            emptyText: 'Không tìm thấy vật tư. Hãy đổi bộ lọc hoặc thêm vật tư mới.',
          }}
          pagination={{
            pageSize: 8,
            showSizeChanger: false,
            showTotal: (total, range) => `Hiển thị ${range[0]}–${range[1]} trong ${total} vật tư`,
          }}
        />

        <Alert
          className="mc-rule"
          showIcon
          type="info"
          message="Quy tắc dữ liệu"
          description="Danh mục chỉ lưu thông tin vận hành của vật tư. Số tồn và dữ liệu tài chính do nghiệp vụ nhập/xuất và báo cáo quản lý, không cập nhật từ màn hình này."
        />
      </div>
    </section>
  );
}
