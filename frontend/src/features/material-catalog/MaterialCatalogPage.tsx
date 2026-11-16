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
 * Các cột chỉ hiển thị trường có thật trong bảng `materials`:
 * code, name, category (nhóm vật tư), unit (đơn vị tính), spctCode, description.
 */
export default function MaterialCatalogPage() {
  const data = useCatalogData();
  const navigate = useNavigate();
  const canManage = usePermission('catalog:manage');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<boolean>();
  const [category, setCategory] = useState<string>();

  const groups = useMemo(
    () => [...new Set(data.materials.map((item) => item.category))].sort(),
    [data.materials],
  );

  const rows = data.materials.filter(
    (item) =>
      (active === undefined || item.isActive === active) &&
      (!category || item.category === category) &&
      `${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
  );

  const columns: TableColumnsType<MaterialApi> = [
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
    { title: 'TÊN VẬT TƯ', dataIndex: 'name', width: 260 },
    { title: 'ĐVT', dataIndex: 'unit', width: 80 },
    { title: 'NHÓM VẬT TƯ', dataIndex: 'category', width: 160 },
    {
      title: 'MÃ SPCT',
      dataIndex: 'spctCode',
      width: 180,
      render: (value: string | null) => value || '—',
    },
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
      width: 135,
      render: (_, item) => (
        <Tag bordered={false} color={item.isActive ? 'success' : 'default'}>
          {item.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng'}
        </Tag>
      ),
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
            value={active}
            onChange={setActive}
            options={[
              { value: true, label: 'Đang sử dụng' },
              { value: false, label: 'Ngừng sử dụng' },
            ]}
          />
          <Select
            allowClear
            showSearch
            aria-label="Nhóm vật tư"
            placeholder="Nhóm vật tư"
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
