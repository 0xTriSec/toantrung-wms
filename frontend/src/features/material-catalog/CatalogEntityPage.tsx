import { useState } from 'react';
import { Alert, Button, Descriptions, Drawer, Form, Input, Modal, Select, Space, Switch, Table, Tag, message } from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { usePermission } from '../auth/AuthContext';
import type { CatalogEntity, EntityKind, PartnerType } from './catalog.types';
import { useCatalogData } from './useCatalogData';
import { saveEntity } from './materialStorage';
import { CATALOG_BASE } from './CatalogLayout';

const labels: Record<EntityKind, { title: string; singular: string; subtitle: string }> = {
  suppliers: {
    title: 'Danh mục đối tác',
    singular: 'đối tác',
    subtitle: 'Quản lý nhà cung cấp, khách hàng và tổ theo mã đối tượng dùng chung.',
  },
  warehouses: {
    title: 'Danh mục kho',
    singular: 'kho',
    subtitle: 'Quản lý mã kho và thông tin kho phục vụ tra cứu vật tư, lô hàng.',
  },
  units: {
    title: 'Danh mục đơn vị tính',
    singular: 'đơn vị tính',
    subtitle: 'Chuẩn hóa đơn vị tính sử dụng khi tạo và chỉnh sửa vật tư.',
  },
};

const partnerTypeLabel: Record<NonNullable<CatalogEntity['partnerType']>, string> = {
  SUPPLIER: 'Nhà cung cấp',
  CUSTOMER: 'Khách hàng',
  TEAM: 'Tổ',
};

export default function CatalogEntityPage({ kind }: { kind: EntityKind }) {
  const data = useCatalogData();
  const canManage = usePermission('catalog:manage');
  const [form] = Form.useForm<CatalogEntity>();
  const [msg, context] = message.useMessage();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<boolean>();
  const [partnerType, setPartnerType] = useState<PartnerType>();
  const [editing, setEditing] = useState<CatalogEntity | null>();
  const [detail, setDetail] = useState<CatalogEntity>();
  const [saving, setSaving] = useState(false);
  const label = labels[kind];
  const rows = data[kind];
  const hasContact = kind === 'suppliers';

  function edit(item: CatalogEntity | null) {
    form.resetFields();
    form.setFieldsValue(item ?? {
      isActive: true,
      ...(kind === 'suppliers' ? { partnerType: 'SUPPLIER' as const } : {}),
    });
    setEditing(item);
  }

  async function save() {
    try {
      const value = await form.validateFields();
      setSaving(true);
      saveEntity(kind, value, editing?.code);
      setEditing(undefined);
      data.reload();
      msg.success('Đã lưu danh mục');
    } catch (error) {
      if (error instanceof Error) msg.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  function close() {
    if (form.isFieldsTouched()) {
      Modal.confirm({ title: 'Bỏ thay đổi chưa lưu?', okText: 'Đóng', cancelText: 'Tiếp tục', onOk: () => setEditing(undefined) });
    } else setEditing(undefined);
  }

  const linkedMaterials = detail
    ? data.materials.filter((material) => (
      kind === 'suppliers'
        ? material.supplierCode === detail.code
        : kind === 'warehouses'
          ? material.warehouseCode === detail.code
          : kind === 'units'
            ? material.unit === detail.code
            : false
    ))
    : [];

  return (
    <section>
      {context}
      <div className="mc-head">
        <div><h1>{label.title}</h1><p className="mc-subtitle">{label.subtitle}</p></div>
        {canManage && <Button type="primary" className="mc-primary" icon={<PlusOutlined />} onClick={() => edit(null)}>Thêm {label.singular}</Button>}
      </div>

      {data.error && <Alert type="error" showIcon message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>} style={{ marginBottom: 16 }} />}

      <div className="mc-card">
        <div className="mc-filters">
          <Input allowClear className="mc-search" prefix={<SearchOutlined />} placeholder="Tìm mã hoặc tên…" aria-label={`Tìm ${label.singular}`} value={search} onChange={(event) => setSearch(event.target.value)} />
          {kind === 'suppliers' && <Select allowClear placeholder="Loại đối tượng" value={partnerType} onChange={setPartnerType} options={Object.entries(partnerTypeLabel).map(([value, text]) => ({ value, label: text }))} />}
          <Select allowClear placeholder="Trạng thái" value={active} onChange={setActive} options={[{ value: true, label: 'Đang sử dụng' }, { value: false, label: 'Ngừng sử dụng' }]} />
          <Button onClick={data.reload}>Làm mới</Button>
        </div>

        <Table<CatalogEntity>
          rowKey="code"
          loading={data.loading}
          dataSource={rows.filter((item) => (active === undefined || item.isActive === active) && (!partnerType || item.partnerType === partnerType) && `${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))}
          size="middle"
          scroll={{ x: hasContact ? 1_050 : 650 }}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          locale={{ emptyText: 'Không có dữ liệu phù hợp' }}
          columns={[
            { title: 'MÃ', dataIndex: 'code', width: 150, render: (value: string, item) => <Button type="link" style={{ padding: 0 }} onClick={() => setDetail(item)}>{value}</Button> },
            { title: 'TÊN', dataIndex: 'name', width: 250 },
            ...(kind === 'suppliers' ? [{ title: 'LOẠI ĐỐI TÁC', dataIndex: 'partnerType', width: 165, render: (value?: CatalogEntity['partnerType']) => partnerTypeLabel[value ?? 'SUPPLIER'] }] : []),
            ...(hasContact ? [{ title: 'ĐIỆN THOẠI', dataIndex: 'phone', width: 140 }, { title: 'EMAIL', dataIndex: 'email', width: 210 }] : [{ title: 'GHI CHÚ', dataIndex: 'note', width: 220 }]),
            { title: 'TRẠNG THÁI', width: 140, render: (_, item) => <Tag bordered={false} color={item.isActive ? 'success' : 'default'}>{item.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng'}</Tag> },
            { title: 'THAO TÁC', width: 120, fixed: 'right', render: (_, item) => <Space size={0}><Button type="link" size="small" onClick={() => setDetail(item)}>Xem</Button>{canManage && <Button type="link" size="small" onClick={() => edit(item)}>Sửa</Button>}</Space> },
          ]}
        />
      </div>

      <Drawer title={`${editing ? 'Sửa' : 'Thêm'} ${label.singular}`} open={editing !== undefined} onClose={close} width="min(440px, 100vw)" extra={<Button type="primary" loading={saving} onClick={save}>Lưu</Button>}>
        <Form form={form} layout="vertical" disabled={saving}>
          <Form.Item label="Mã" name="code" rules={[{ required: true, whitespace: true, message: 'Nhập mã' }]}>
            <Input maxLength={100} disabled={!!editing} placeholder={kind === 'suppliers' ? 'VD: M00325' : kind === 'warehouses' ? 'VD: KCTY' : 'VD: Bộ'} />
          </Form.Item>
          <Form.Item label="Tên" name="name" rules={[{ required: true, whitespace: true, message: 'Nhập tên' }]}><Input maxLength={200} /></Form.Item>
          {kind === 'suppliers' && <Form.Item label="Loại đối tác" name="partnerType" rules={[{ required: true, message: 'Chọn loại đối tác' }]}><Select options={Object.entries(partnerTypeLabel).map(([value, text]) => ({ value, label: text }))} /></Form.Item>}
          {hasContact && <><Form.Item label="Điện thoại" name="phone" rules={[{ pattern: /^[+0-9() .-]{6,25}$/, message: 'Kiểm tra số điện thoại' }]}><Input /></Form.Item><Form.Item label="Email" name="email" rules={[{ type: 'email', message: 'Email chưa đúng định dạng' }]}><Input /></Form.Item></>}
          {kind !== 'units' && <Form.Item label="Địa chỉ" name="address"><Input.TextArea maxLength={500} rows={2} /></Form.Item>}
          <Form.Item label="Ghi chú" name="note"><Input.TextArea maxLength={500} rows={3} /></Form.Item>
          <Form.Item label="Đang sử dụng" name="isActive" valuePropName="checked"><Switch /></Form.Item>
        </Form>
        <Alert type="info" showIcon message="Giữ nguyên tham chiếu" description="Mã đã tạo được giữ cố định. Ngừng sử dụng sẽ ẩn khỏi lựa chọn mới; các dữ liệu đã liên kết vẫn được giữ lại." />
      </Drawer>

      <Drawer title={`Thông tin ${label.singular}`} open={!!detail} onClose={() => setDetail(undefined)} width="min(560px, 100vw)">
        {detail && <>
          <Descriptions column={1} bordered size="small" items={[
            { key: 'code', label: 'Mã', children: detail.code },
            { key: 'name', label: 'Tên', children: detail.name },
            ...(kind === 'suppliers' ? [{ key: 'partnerType', label: 'Loại đối tác', children: partnerTypeLabel[detail.partnerType ?? 'SUPPLIER'] }] : []),
            { key: 'phone', label: 'Điện thoại', children: detail.phone || '—' },
            { key: 'email', label: 'Email', children: detail.email || '—' },
            { key: 'address', label: 'Địa chỉ', children: detail.address || '—' },
            { key: 'note', label: 'Ghi chú', children: detail.note || '—' },
          ]} />
          <h3 style={{ marginTop: 28 }}>Vật tư liên kết ({linkedMaterials.length})</h3><Table rowKey="code" size="small" dataSource={linkedMaterials} columns={[{ title: 'Mã', dataIndex: 'code', render: (code: string) => <Link to={`${CATALOG_BASE}/materials/${encodeURIComponent(code)}`}>{code}</Link> }, { title: 'Tên', dataIndex: 'name' }]} />
        </>}
      </Drawer>
    </section>
  );
}
