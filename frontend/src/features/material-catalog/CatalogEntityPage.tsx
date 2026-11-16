import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  message,
} from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { usePermission } from '../auth/AuthContext';
import type { EntityKind } from './catalog.types';
import { useCatalogData } from './useCatalogData';
import {
  createSupplier,
  deactivateSupplier,
  describeCatalogError,
  updateSupplier,
  type SupplierApi,
} from './catalogApi';

/**
 * Danh mục đối tác (nhà cung cấp) ghi qua API BE (Giai đoạn 2, P0.2).
 *
 * Kho là danh mục hệ thống do migration quản lý nên chỉ đọc.
 * Đơn vị tính không có bảng riêng — BE lưu trực tiếp trên vật tư.
 */

const labels: Record<EntityKind, { title: string; singular: string; subtitle: string }> = {
  suppliers: {
    title: 'Danh mục đối tác',
    singular: 'đối tác',
    subtitle: 'Quản lý nhà cung cấp, khách hàng và tổ theo mã đối tượng dùng chung.',
  },
  warehouses: {
    title: 'Danh mục kho',
    singular: 'kho',
    subtitle: 'Danh mục kho do hệ thống quản lý, dùng để tra cứu vật tư và lô hàng.',
  },
  units: {
    title: 'Danh mục đơn vị tính',
    singular: 'đơn vị tính',
    subtitle: 'Đơn vị tính lấy từ danh mục vật tư — nguồn sự thật duy nhất.',
  },
};

interface SupplierValues {
  code: string;
  name: string;
  taxCode?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  description?: string | null;
  isActive: boolean;
}

export default function CatalogEntityPage({ kind }: { kind: EntityKind }) {
  const data = useCatalogData();
  const canManage = usePermission('catalog:manage');
  const [form] = Form.useForm<SupplierValues>();
  const [msg, context] = message.useMessage();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<boolean>();
  const [editing, setEditing] = useState<SupplierApi | null | undefined>();
  const [detail, setDetail] = useState<SupplierApi>();
  const [saving, setSaving] = useState(false);
  const label = labels[kind];

  const units = useMemo(
    () => [...new Set(data.materials.map((item) => item.unit))].filter(Boolean).sort(),
    [data.materials],
  );

  const supplierRows = data.suppliers.filter(
    (item) =>
      (active === undefined || item.isActive === active) &&
      `${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
  );

  const warehouseRows = data.warehouses.filter((item) =>
    `${item.warehouseCode} ${item.warehouseName}`
      .toLocaleLowerCase('vi')
      .includes(search.trim().toLocaleLowerCase('vi')),
  );

  const unitRows = units.filter((unit) =>
    unit.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')),
  );

  function edit(item: SupplierApi | null) {
    form.resetFields();
    form.setFieldsValue(
      item ?? { isActive: true },
    );
    setEditing(item);
  }

  async function save() {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload = {
        name: values.name.trim(),
        taxCode: values.taxCode?.trim() || null,
        contactName: values.contactName?.trim() || null,
        phone: values.phone?.trim() || null,
        email: values.email?.trim() || null,
        address: values.address?.trim() || null,
        description: values.description?.trim() || null,
        isActive: values.isActive,
      };
      if (editing) {
        await updateSupplier(editing.id, payload);
        msg.success('Đã cập nhật danh mục');
      } else {
        await createSupplier({ code: values.code.trim(), ...payload });
        msg.success('Đã lưu danh mục');
      }
      setEditing(undefined);
      await data.reload();
    } catch (cause) {
      if (isFormValidationError(cause)) return;
      msg.error(describeCatalogError(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(item: SupplierApi) {
    Modal.confirm({
      title: 'Ngừng sử dụng đối tác?',
      content: `Đối tác ${item.code} sẽ bị ẩn khỏi danh sách chọn. Dữ liệu đã liên kết vẫn được giữ nguyên.`,
      okText: 'Ngừng sử dụng',
      cancelText: 'Hủy',
      onOk: async () => {
        await deactivateSupplier(item.id);
        msg.success('Đã ngừng sử dụng');
        await data.reload();
      },
    });
  }

  function close() {
    if (form.isFieldsTouched()) {
      Modal.confirm({
        title: 'Bỏ thay đổi chưa lưu?',
        okText: 'Đóng',
        cancelText: 'Tiếp tục',
        onOk: () => setEditing(undefined),
      });
    } else setEditing(undefined);
  }

  return (
    <section>
      {context}
      <div className="mc-head">
        <div>
          <h1>{label.title}</h1>
          <p className="mc-subtitle">{label.subtitle}</p>
        </div>
        {kind === 'suppliers' && canManage && (
          <Button type="primary" className="mc-primary" icon={<PlusOutlined />} onClick={() => edit(null)}>
            Thêm {label.singular}
          </Button>
        )}
      </div>

      {data.error && (
        <Alert
          type="error"
          showIcon
          message={data.error}
          action={<Button onClick={data.reload}>Thử lại</Button>}
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="mc-card">
        <div className="mc-filters">
          <Input
            allowClear
            className="mc-search"
            prefix={<SearchOutlined />}
            placeholder="Tìm mã hoặc tên…"
            aria-label={`Tìm ${label.singular}`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {kind === 'suppliers' && (
            <Select
              allowClear
              placeholder="Trạng thái"
              value={active}
              onChange={setActive}
              options={[
                { value: true, label: 'Đang sử dụng' },
                { value: false, label: 'Ngừng sử dụng' },
              ]}
            />
          )}
          <Button onClick={data.reload}>Làm mới</Button>
        </div>

        {kind === 'suppliers' && (
          <Table<SupplierApi>
            rowKey="id"
            loading={data.loading}
            dataSource={supplierRows}
            size="middle"
            scroll={{ x: 1050 }}
            pagination={{ pageSize: 8, showSizeChanger: false }}
            locale={{ emptyText: 'Không có dữ liệu phù hợp' }}
            columns={[
              {
                title: 'MÃ',
                dataIndex: 'code',
                width: 150,
                render: (value: string, item) => (
                  <Button type="link" style={{ padding: 0 }} onClick={() => setDetail(item)}>
                    {value}
                  </Button>
                ),
              },
              { title: 'TÊN', dataIndex: 'name', width: 250 },
              {
                title: 'MÃ SỐ THUẾ',
                dataIndex: 'taxCode',
                width: 140,
                render: (value: string | null) => value || '—',
              },
              {
                title: 'ĐIỆN THOẠI',
                dataIndex: 'phone',
                width: 140,
                render: (value: string | null) => value || '—',
              },
              {
                title: 'EMAIL',
                dataIndex: 'email',
                width: 210,
                render: (value: string | null) => value || '—',
              },
              {
                title: 'TRẠNG THÁI',
                width: 140,
                render: (_, item) => (
                  <Tag bordered={false} color={item.isActive ? 'success' : 'default'}>
                    {item.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng'}
                  </Tag>
                ),
              },
              {
                title: 'THAO TÁC',
                width: 160,
                fixed: 'right',
                render: (_, item) => (
                  <Space size={0}>
                    <Button type="link" size="small" onClick={() => setDetail(item)}>
                      Xem
                    </Button>
                    {canManage && (
                      <Button type="link" size="small" onClick={() => edit(item)}>
                        Sửa
                      </Button>
                    )}
                    {canManage && item.isActive && (
                      <Button type="link" size="small" danger onClick={() => deactivate(item)}>
                        Ngừng dùng
                      </Button>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        )}

        {kind === 'warehouses' && (
          <Table
            rowKey="id"
            loading={data.loading}
            dataSource={warehouseRows}
            size="middle"
            pagination={false}
            locale={{ emptyText: 'Chưa có kho trong danh mục hệ thống' }}
            columns={[
              { title: 'MÃ KHO', dataIndex: 'warehouseCode', width: 160 },
              { title: 'TÊN KHO', dataIndex: 'warehouseName', width: 260 },
              { title: 'LOẠI KHO', dataIndex: 'warehouseType', width: 160 },
            ]}
          />
        )}

        {kind === 'units' && (
          <Table
            rowKey="unit"
            loading={data.loading}
            dataSource={unitRows.map((unit) => ({ unit }))}
            size="middle"
            pagination={false}
            locale={{ emptyText: 'Chưa có vật tư nào trong danh mục' }}
            columns={[{ title: 'ĐƠN VỊ TÍNH', dataIndex: 'unit', width: 260 }]}
          />
        )}
      </div>

      <Drawer
        title={editing ? `Sửa đối tác · ${editing.code}` : 'Thêm đối tác mới'}
        open={editing !== undefined}
        onClose={close}
        width="min(460px, 100vw)"
        className="mc-drawer mc-drawer-form"
        extra={
          <Space size={8}>
            <Button className="mc-ghost" onClick={close}>
              Hủy
            </Button>
            <Button type="primary" className="mc-primary" loading={saving} onClick={save}>
              Lưu
            </Button>
          </Space>
        }
      >
        <Form form={form} layout="vertical" disabled={saving}>
          <Form.Item
            label="Mã"
            name="code"
            rules={[
              { required: true, whitespace: true, message: 'Nhập mã' },
              { max: 50, message: 'Mã tối đa 50 ký tự' },
            ]}
          >
            <Input maxLength={50} disabled={!!editing} placeholder="VD: M00325" />
          </Form.Item>
          <Form.Item
            label="Tên"
            name="name"
            rules={[
              { required: true, whitespace: true, message: 'Nhập tên' },
              { max: 200, message: 'Tên tối đa 200 ký tự' },
            ]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item label="Mã số thuế" name="taxCode" rules={[{ max: 50, message: 'Tối đa 50 ký tự' }]}>
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item label="Người liên hệ" name="contactName" rules={[{ max: 100, message: 'Tối đa 100 ký tự' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            label="Điện thoại"
            name="phone"
            rules={[{ pattern: /^\+?[0-9][0-9 ().-]{5,29}$/, message: 'Kiểm tra số điện thoại' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label="Email"
            name="email"
            rules={[{ type: 'email', message: 'Email chưa đúng định dạng' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label="Địa chỉ" name="address" rules={[{ max: 500, message: 'Tối đa 500 ký tự' }]}>
            <Input.TextArea maxLength={500} rows={2} />
          </Form.Item>
          <Form.Item label="Ghi chú" name="description" rules={[{ max: 1000, message: 'Tối đa 1000 ký tự' }]}>
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
          <Form.Item label="Đang sử dụng" name="isActive" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
        <Alert
          type="info"
          showIcon
          message="Giữ nguyên tham chiếu"
          description="Mã đã tạo được giữ cố định. Ngừng sử dụng sẽ ẩn khỏi lựa chọn mới; các dữ liệu đã liên kết vẫn được giữ lại."
        />
      </Drawer>

      <Drawer
        title={`Thông tin ${label.singular}`}
        open={!!detail}
        onClose={() => setDetail(undefined)}
        width="min(560px, 100vw)"
        className="mc-drawer mc-drawer-detail"
        extra={
          detail && canManage && kind === 'suppliers' ? (
            <Button
              type="primary"
              className="mc-primary"
              onClick={() => {
                const current = detail;
                setDetail(undefined);
                edit(current);
              }}
            >
              Sửa
            </Button>
          ) : undefined
        }
      >
        {detail && (
          <>
            <div className="mc-detail-hero">
              <div className="mc-detail-avatar" aria-hidden="true">
                {detail.code.slice(0, 2).toUpperCase()}
              </div>
              <div className="mc-detail-hero-main">
                <span>Đối tác · {detail.code}</span>
                <b>{detail.name}</b>
                <Tag bordered={false} color={detail.isActive ? 'success' : 'default'}>
                  {detail.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng'}
                </Tag>
              </div>
            </div>
            <Descriptions
              column={1}
              bordered
              size="middle"
              className="mc-detail-desc"
              items={[
                { key: 'code', label: 'Mã', children: <b>{detail.code}</b> },
                { key: 'name', label: 'Tên', children: detail.name },
                { key: 'taxCode', label: 'Mã số thuế', children: detail.taxCode || '—' },
                { key: 'contactName', label: 'Người liên hệ', children: detail.contactName || '—' },
                { key: 'phone', label: 'Điện thoại', children: detail.phone || '—' },
                { key: 'email', label: 'Email', children: detail.email || '—' },
                { key: 'address', label: 'Địa chỉ', children: detail.address || '—' },
                { key: 'description', label: 'Ghi chú', children: detail.description || '—' },
              ]}
            />
            <div className="mc-detail-note">Thông tin chỉ đọc từ danh mục dùng chung — sửa đổi được ghi nhận bởi người có quyền quản lý.</div>
          </>
        )}
      </Drawer>
    </section>
  );
}

function isFormValidationError(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { errorFields?: unknown }).errorFields)
  );
}
