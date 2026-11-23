import { useCallback, useEffect, useMemo, useState } from 'react';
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
import type { TableColumnsType } from 'antd';
import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { usePermission } from '../auth/AuthContext';
import {
  createOutboundRecipient,
  deactivateOutboundRecipient,
  describeCatalogError,
  fetchOutboundRecipients,
  updateOutboundRecipient,
  type OutboundRecipientApi,
} from './catalogApi';
import {
  fetchOutboundVouchers,
  type OutboundVoucherApi,
} from '../outbound-voucher/outboundVoucherApi';

/**
 * Danh mục đối tượng nhận (outbound_recipients) — nguồn sự thật duy nhất là BE.
 *
 * Đồng bộ với Danh mục đối tác / Công trình:
 * - Mã giữ cố định sau khi tạo (BE không cho đổi mã để giữ tham chiếu phiếu xuất).
 * - Ngừng sử dụng chỉ ẩn khỏi lựa chọn mới, phiếu cũ vẫn giữ nguyên.
 * - `catalog:view` để xem, `catalog:manage` để thêm/sửa/ngừng dùng.
 */

const VOUCHER_STATUS_LABEL: Record<string, { text: string; color: string }> = {
  DRAFT: { text: 'Nháp', color: 'default' },
  APPROVED: { text: 'Đã duyệt', color: 'blue' },
  CONFIRMED: { text: 'Hoàn thành', color: 'success' },
  CANCELLED: { text: 'Đã hủy', color: 'error' },
};

interface RecipientValues {
  code: string;
  name: string;
  isActive: boolean;
}

export default function RecipientManagement() {
  const canManage = usePermission('catalog:manage');
  const [form] = Form.useForm<RecipientValues>();
  const [msg, context] = message.useMessage();

  const [rows, setRows] = useState<OutboundRecipientApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<boolean>();
  const [editing, setEditing] = useState<OutboundRecipientApi | null | undefined>();
  const [detail, setDetail] = useState<OutboundRecipientApi>();
  const [saving, setSaving] = useState(false);

  const [vouchers, setVouchers] = useState<OutboundVoucherApi[]>([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [recipients, outbound] = await Promise.all([
        fetchOutboundRecipients(),
        fetchOutboundVouchers(),
      ]);
      setRows(recipients);
      setVouchers(outbound);
      setError('');
    } catch (cause) {
      setError(describeCatalogError(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(
    () =>
      rows.filter(
        (item) =>
          (active === undefined || item.isActive === active) &&
          `${item.code} ${item.name}`
            .toLocaleLowerCase('vi')
            .includes(search.trim().toLocaleLowerCase('vi')),
      ),
    [rows, active, search],
  );

  const recipientVouchers = useMemo(
    () => (detail ? vouchers.filter((voucher) => voucher.recipientId === detail.id) : []),
    [vouchers, detail],
  );

  function edit(item: OutboundRecipientApi | null) {
    form.resetFields();
    form.setFieldsValue(item ?? { isActive: true });
    setEditing(item);
  }

  async function save() {
    try {
      const values = await form.validateFields();
      setSaving(true);
      if (editing) {
        await updateOutboundRecipient(editing.id, {
          name: values.name.trim(),
          isActive: values.isActive,
        });
        msg.success('Đã cập nhật đối tượng nhận');
      } else {
        await createOutboundRecipient({ code: values.code.trim(), name: values.name.trim() });
        msg.success('Đã thêm đối tượng nhận');
      }
      setEditing(undefined);
      await reload();
    } catch (cause) {
      if (isFormValidationError(cause)) return;
      msg.error(describeCatalogError(cause));
    } finally {
      setSaving(false);
    }
  }

  function deactivate(item: OutboundRecipientApi) {
    Modal.confirm({
      title: 'Ngừng sử dụng đối tượng nhận?',
      content: `Đối tượng ${item.code} sẽ bị ẩn khỏi danh sách chọn khi tạo phiếu xuất. Các phiếu đã liên kết vẫn được giữ nguyên.`,
      okText: 'Ngừng sử dụng',
      cancelText: 'Hủy',
      onOk: async () => {
        await deactivateOutboundRecipient(item.id);
        msg.success('Đã ngừng sử dụng đối tượng nhận');
        await reload();
      },
    });
  }

  const columns: TableColumnsType<OutboundRecipientApi> = [
    {
      title: 'MÃ ĐỐI TƯỢNG',
      dataIndex: 'code',
      width: 180,
      render: (code: string, item) => (
        <Button type="link" style={{ padding: 0 }} onClick={() => setDetail(item)}>
          {code}
        </Button>
      ),
    },
    { title: 'TÊN ĐỐI TƯỢNG NHẬN', dataIndex: 'name', width: 300 },
    {
      title: 'ĐANG SỬ DỤNG',
      dataIndex: 'isActive',
      width: 150,
      render: (value: boolean) => (
        <Tag bordered={false} color={value ? 'success' : 'default'}>
          {value ? 'Đang sử dụng' : 'Ngừng sử dụng'}
        </Tag>
      ),
    },
    {
      title: 'THAO TÁC',
      width: 180,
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
  ];

  return (
    <section>
      {context}
      <div className="mc-head">
        <div>
          <h1>Danh mục đối tượng nhận</h1>
          <p className="mc-subtitle">
            Quản lý đối tượng nhận dùng khi tạo phiếu xuất. Mã giữ cố định để giữ tham chiếu chứng từ.
          </p>
        </div>
        {canManage && (
          <Button
            type="primary"
            className="mc-primary"
            icon={<PlusOutlined />}
            onClick={() => edit(null)}
          >
            Thêm đối tượng nhận
          </Button>
        )}
      </div>

      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          action={<Button onClick={reload}>Thử lại</Button>}
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="mc-card">
        <div className="mc-filters">
          <Input
            allowClear
            className="mc-search"
            prefix={<SearchOutlined />}
            placeholder="Tìm mã hoặc tên đối tượng nhận…"
            aria-label="Tìm đối tượng nhận"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            allowClear
            placeholder="Trạng thái sử dụng"
            value={active}
            onChange={setActive}
            options={[
              { value: true, label: 'Đang sử dụng' },
              { value: false, label: 'Ngừng sử dụng' },
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={reload}>
            Làm mới
          </Button>
        </div>

        <Table<OutboundRecipientApi>
          rowKey="id"
          columns={columns}
          loading={loading}
          dataSource={filtered}
          size="middle"
          scroll={{ x: 900 }}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          locale={{ emptyText: 'Không tìm thấy đối tượng nhận phù hợp.' }}
        />
      </div>

      <Drawer
        title={editing ? `Sửa đối tượng nhận · ${editing.code}` : 'Thêm đối tượng nhận mới'}
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        width="min(460px, 100vw)"
        className="mc-drawer mc-drawer-form"
        extra={
          <Space size={8}>
            <Button className="mc-ghost" onClick={() => setEditing(undefined)}>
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
            label="Mã đối tượng *"
            name="code"
            rules={[
              { required: true, whitespace: true, message: 'Nhập mã đối tượng' },
              { max: 50, message: 'Mã tối đa 50 ký tự' },
            ]}
          >
            <Input disabled={!!editing} maxLength={50} placeholder="VD: KH-001" />
          </Form.Item>
          <Form.Item
            label="Tên đối tượng nhận *"
            name="name"
            rules={[
              { required: true, whitespace: true, message: 'Nhập tên đối tượng' },
              { max: 200, message: 'Tên tối đa 200 ký tự' },
            ]}
          >
            <Input maxLength={200} placeholder="VD: Công trình A / Khách hàng B" />
          </Form.Item>
          <Form.Item label="Đang sử dụng" name="isActive" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
        <Alert
          type="info"
          showIcon
          message="Giữ nguyên tham chiếu"
          description="Mã đã tạo được giữ cố định. Ngừng sử dụng sẽ ẩn khỏi lựa chọn khi tạo phiếu xuất; các phiếu đã liên kết vẫn được giữ lại."
        />
      </Drawer>

      <Drawer
        title="Thông tin đối tượng nhận"
        open={Boolean(detail)}
        onClose={() => setDetail(undefined)}
        width="min(720px, 100vw)"
        className="mc-drawer mc-drawer-detail"
      >
        {detail && (
          <>
            <div className="mc-detail-hero">
              <div className="mc-detail-avatar" aria-hidden="true">
                {detail.code.slice(0, 2).toUpperCase()}
              </div>
              <div className="mc-detail-hero-main">
                <span>Đối tượng nhận · {detail.code}</span>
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
                {
                  key: 'isActive',
                  label: 'Đang sử dụng',
                  children: detail.isActive ? 'Có' : 'Không',
                },
              ]}
            />

            <h3 style={{ marginTop: 24 }}>Phiếu xuất của đối tượng ({recipientVouchers.length})</h3>
            <Table
              rowKey="id"
              size="small"
              dataSource={recipientVouchers}
              pagination={{ pageSize: 5, showSizeChanger: false }}
              locale={{ emptyText: 'Đối tượng chưa có phiếu xuất' }}
              columns={[
                { title: 'SỐ PHIẾU', dataIndex: 'issueNumber', render: (value: string | null) => value || '—' },
                {
                  title: 'NGÀY',
                  dataIndex: 'issueDate',
                  render: (value: string | null) => (value ? value.slice(0, 10) : '—'),
                },
                {
                  title: 'TRẠNG THÁI',
                  dataIndex: 'status',
                  render: (value: string) => {
                    const meta = VOUCHER_STATUS_LABEL[value] ?? { text: value, color: 'default' };
                    return <Tag bordered={false} color={meta.color}>{meta.text}</Tag>;
                  },
                },
                {
                  title: 'SỐ DÒNG',
                  dataIndex: 'lines',
                  render: (lines: { id: string }[]) => lines?.length ?? 0,
                },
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
