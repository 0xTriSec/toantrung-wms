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
  createProjectSite,
  deactivateProjectSite,
  describeCatalogError,
  fetchProjectSites,
  updateProjectSite,
  type ProjectSiteApi,
} from '../material-catalog/catalogApi';
import {
  fetchOutboundVouchers,
  type OutboundVoucherApi,
} from '../outbound-voucher/outboundVoucherApi';

/**
 * Danh mục công trình đọc/ghi qua API BE (Giai đoạn 2, P0.2).
 *
 * Trước Giai đoạn 2: màn hình này đọc `localStorage` (`projectStorage.ts`)
 * và hiển thị phiếu xuất/trả/thu hồi từ dữ liệu demo, nên công trình tạo
 * trên UI không tồn tại trong DB và không dùng được để gắn phiếu xuất.
 *
 * Mô hình dữ liệu BE (`project_sites`): code, name, address, description,
 * contractNumber, isInternal, status, isActive.
 */

const STATUS_OPTIONS = [
  { value: 'IN_PROGRESS', label: 'Đang thi công' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

// Hiển thị tương thích dữ liệu cũ: BE lưu `status` là string tự do
// (BE không validate enum) nên bản ghi PLANNED cũ tự hiển thị như
// IN_PROGRESS ("Đang thi công") theo yêu cầu BA 2026-11-19, chỉ cho
// chọn mới 3 trạng thái: IN_PROGRESS / COMPLETED / CANCELLED.
const LEGACY_STATUS_LABEL: Record<string, string> = {
  PLANNED: 'Đang thi công',
};

const STATUS_LABEL: Record<string, string> = {
  ...LEGACY_STATUS_LABEL,
  ...Object.fromEntries(STATUS_OPTIONS.map((option) => [option.value, option.label])),
};

const STATUS_COLOR: Record<string, string> = {
  PLANNED: 'blue',
  IN_PROGRESS: 'blue',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

const VOUCHER_STATUS_LABEL: Record<string, { text: string; color: string }> = {
  DRAFT: { text: 'Nháp', color: 'default' },
  APPROVED: { text: 'Đã duyệt', color: 'blue' },
  CONFIRMED: { text: 'Hoàn thành', color: 'success' },
  CANCELLED: { text: 'Đã hủy', color: 'error' },
};

interface ProjectValues {
  code: string;
  name: string;
  contractNumber?: string | null;
  address?: string | null;
  description?: string | null;
  isInternal?: boolean;
  status?: string | null;
  isActive: boolean;
}

export default function ProjectManagement() {
  const canManage = usePermission('catalog:manage');
  const [form] = Form.useForm<ProjectValues>();
  const [msg, context] = message.useMessage();

  const [rows, setRows] = useState<ProjectSiteApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<boolean>();
  const [statusFilter, setStatusFilter] = useState<string>();
  const [editing, setEditing] = useState<ProjectSiteApi | null | undefined>();
  const [detail, setDetail] = useState<ProjectSiteApi>();
  const [saving, setSaving] = useState(false);

  const [vouchers, setVouchers] = useState<OutboundVoucherApi[]>([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [sites, outbound] = await Promise.all([
        fetchProjectSites(),
        fetchOutboundVouchers(),
      ]);
      setRows(sites);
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
          (statusFilter === undefined ||
            (item.status === 'PLANNED' ? 'IN_PROGRESS' : item.status) === statusFilter) &&
          `${item.code} ${item.name} ${item.contractNumber ?? ''}`
            .toLocaleLowerCase('vi')
            .includes(search.trim().toLocaleLowerCase('vi')),
      ),
    [rows, active, statusFilter, search],
  );

  const projectVouchers = useMemo(
    () =>
      detail
        ? vouchers.filter((voucher) => voucher.projectId === detail.id)
        : [],
    [vouchers, detail],
  );

  function edit(item: ProjectSiteApi | null) {
    form.resetFields();
    if (!item) {
      form.setFieldsValue({
        isActive: true,
        isInternal: false,
        status: 'IN_PROGRESS',
      });
    } else {
      // Bản ghi cũ status = PLANNED: chuẩn hoá về IN_PROGRESS khi mở form
      // để Select luôn hiển thị "Đang thi công" theo yêu cầu BA 2026-11-19.
      form.setFieldsValue({
        ...item,
        status: item.status === 'PLANNED' ? 'IN_PROGRESS' : item.status,
      });
    }
    setEditing(item);
  }

  async function save() {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload = {
        name: values.name.trim(),
        contractNumber: values.contractNumber?.trim() || null,
        address: values.address?.trim() || null,
        description: values.description?.trim() || null,
        isInternal: values.isInternal ?? false,
        status: values.status ?? null,
        isActive: values.isActive,
      };
      if (editing) {
        await updateProjectSite(editing.id, payload);
        msg.success('Đã cập nhật công trình');
      } else {
        await createProjectSite({ code: values.code.trim(), ...payload });
        msg.success('Đã thêm công trình');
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

  function deactivate(item: ProjectSiteApi) {
    Modal.confirm({
      title: 'Ngừng sử dụng công trình?',
      content: `Công trình ${item.code} sẽ bị ẩn khỏi danh sách chọn khi tạo phiếu xuất. Dữ liệu đã liên kết vẫn được giữ nguyên.`,
      okText: 'Ngừng sử dụng',
      cancelText: 'Hủy',
      onOk: async () => {
        await deactivateProjectSite(item.id);
        msg.success('Đã ngừng sử dụng công trình');
        await reload();
      },
    });
  }

  const columns: TableColumnsType<ProjectSiteApi> = [
    {
      title: 'MÃ CÔNG TRÌNH',
      dataIndex: 'code',
      width: 170,
      render: (code: string, item) => (
        <Button type="link" style={{ padding: 0 }} onClick={() => setDetail(item)}>
          {code}
        </Button>
      ),
    },
    { title: 'TÊN CÔNG TRÌNH', dataIndex: 'name', width: 280 },
    {
      title: 'SỐ HỢP ĐỒNG',
      dataIndex: 'contractNumber',
      width: 190,
      render: (value: string | null) => value || '—',
    },
    {
      title: 'TRẠNG THÁI',
      dataIndex: 'status',
      width: 150,
      render: (value: string | null) => (
        <Tag bordered={false} color={STATUS_COLOR[value ?? '']}>
          {STATUS_LABEL[value ?? ''] ?? value ?? '—'}
        </Tag>
      ),
    },
    {
      title: 'NỘI BỘ',
      dataIndex: 'isInternal',
      width: 100,
      render: (value: boolean) => (value ? 'Có' : 'Không'),
    },
    {
      title: 'ĐANG SỬ DỤNG',
      dataIndex: 'isActive',
      width: 140,
      render: (value: boolean) => (
        <Tag bordered={false} color={value ? 'success' : 'default'}>
          {value ? 'Đang sử dụng' : 'Ngừng sử dụng'}
        </Tag>
      ),
    },
    {
      title: 'THAO TÁC',
      width: 170,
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
          <h1>Danh mục công trình</h1>
          <p className="mc-subtitle">
            Quản lý công trình và số hợp đồng dùng làm căn cứ duyệt phiếu xuất.
          </p>
        </div>
        {canManage && (
          <Button
            type="primary"
            className="mc-primary"
            icon={<PlusOutlined />}
            onClick={() => edit(null)}
          >
            Thêm công trình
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
            placeholder="Tìm mã, tên hoặc số hợp đồng…"
            aria-label="Tìm công trình"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            aria-label="Lọc trạng thái công trình"
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_OPTIONS}
            style={{ minWidth: 170 }}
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

        <Table<ProjectSiteApi>
          rowKey="id"
          columns={columns}
          loading={loading}
          dataSource={filtered}
          size="middle"
          scroll={{ x: 1200 }}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          locale={{ emptyText: 'Không tìm thấy công trình phù hợp.' }}
        />
      </div>

      <Drawer
        title={editing ? 'Sửa công trình' : 'Thêm công trình'}
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        width="min(520px, 100vw)"
        extra={
          <Button type="primary" loading={saving} onClick={save}>
            Lưu
          </Button>
        }
      >
        <Form form={form} layout="vertical" disabled={saving}>
          <Form.Item
            label="Mã công trình *"
            name="code"
            rules={[
              { required: true, whitespace: true, message: 'Nhập mã công trình' },
              { max: 50, message: 'Mã tối đa 50 ký tự' },
            ]}
          >
            <Input disabled={!!editing} maxLength={50} placeholder="VD: CT-001" />
          </Form.Item>
          <Form.Item
            label="Tên công trình *"
            name="name"
            rules={[
              { required: true, whitespace: true, message: 'Nhập tên công trình' },
              { max: 200, message: 'Tên tối đa 200 ký tự' },
            ]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item
            label="Số hợp đồng / báo giá"
            name="contractNumber"
            extra="Bắt buộc để duyệt phiếu xuất cho công trình này."
            rules={[{ max: 100, message: 'Tối đa 100 ký tự' }]}
          >
            <Input maxLength={100} placeholder="VD: 22512/2025/HĐCCTB" />
          </Form.Item>
          <Form.Item label="Trạng thái" name="status">
            <Select allowClear options={STATUS_OPTIONS} />
          </Form.Item>
          <Form.Item label="Công trình nội bộ" name="isInternal" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item label="Địa chỉ" name="address" rules={[{ max: 500, message: 'Tối đa 500 ký tự' }]}>
            <Input.TextArea maxLength={500} rows={2} />
          </Form.Item>
          <Form.Item label="Mô tả" name="description" rules={[{ max: 1000, message: 'Tối đa 1000 ký tự' }]}>
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
          <Form.Item label="Đang sử dụng" name="isActive" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Drawer>

      <Drawer
        title="Thông tin công trình"
        open={Boolean(detail)}
        onClose={() => setDetail(undefined)}
        width="min(720px, 100vw)"
      >
        {detail && (
          <>
            <Descriptions
              column={1}
              bordered
              size="small"
              items={[
                { key: 'code', label: 'Mã', children: detail.code },
                { key: 'name', label: 'Tên', children: detail.name },
                {
                  key: 'contractNumber',
                  label: 'Số hợp đồng',
                  children: detail.contractNumber || '—',
                },
                {
                  key: 'status',
                  label: 'Trạng thái',
                  children: STATUS_LABEL[detail.status ?? ''] ?? detail.status ?? '—',
                },
                { key: 'address', label: 'Địa chỉ', children: detail.address || '—' },
                {
                  key: 'isInternal',
                  label: 'Nội bộ',
                  children: detail.isInternal ? 'Có' : 'Không',
                },
                {
                  key: 'isActive',
                  label: 'Đang sử dụng',
                  children: detail.isActive ? 'Có' : 'Không',
                },
                { key: 'description', label: 'Mô tả', children: detail.description || '—' },
              ]}
            />

            <h3 style={{ marginTop: 24 }}>Phiếu xuất của công trình ({projectVouchers.length})</h3>
            <Table
              rowKey="id"
              size="small"
              dataSource={projectVouchers}
              pagination={{ pageSize: 5, showSizeChanger: false }}
              locale={{ emptyText: 'Công trình chưa có phiếu xuất' }}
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
