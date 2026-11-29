import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import { PlusOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { usePermission } from '../auth/AuthContext';
import {
  createProjectSite,
  describeCatalogError,
  fetchProjectMaterials,
  fetchProjectSites,
  updateProjectSite,
  type ProjectMaterialApi,
  type ProjectSiteApi,
} from '../material-catalog/catalogApi';
import {
  fetchOutboundVouchers,
  type OutboundVoucherApi,
} from '../outbound-voucher/outboundVoucherApi';
import VoucherPrint02VT from '../../components/VoucherPrint02VT';
import './project-site.css';

/**
 * Danh mục công trình đọc/ghi qua API BE (Giai đoạn 2, P0.2).
 *
 * Trước Giai đoạn 2: màn hình này đọc `localStorage` (`projectStorage.ts`)
 * và hiển thị phiếu xuất/trả/thu hồi từ dữ liệu demo, nên công trình tạo
 * trên UI không tồn tại trong DB và không dùng được để gắn phiếu xuất.
 *
 * Mô hình dữ liệu BE (`project_sites`): code, name, address, description,
 * contractNumber, status (isInternal/isActive vẫn tồn tại ở DB/API để tương
 * thích dữ liệu cũ nhưng UI đã ẩn theo yêu cầu BA 2026-11-25).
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
  status?: string | null;
}

export default function ProjectManagement() {
  const canManage = usePermission('catalog:manage');
  const [form] = Form.useForm<ProjectValues>();
  const [msg, context] = message.useMessage();

  const [rows, setRows] = useState<ProjectSiteApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>();
  const [editing, setEditing] = useState<ProjectSiteApi | null | undefined>();
  const [detail, setDetail] = useState<ProjectSiteApi>();
  const [saving, setSaving] = useState(false);

  const [vouchers, setVouchers] = useState<OutboundVoucherApi[]>([]);
  // BA 2026-11-29: vật tư đã nhập/xuất của công trình (đọc-only).
  const [projectMaterials, setProjectMaterials] = useState<ProjectMaterialApi[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  // BA 2026-11-29: phiếu xuất đang xem trong modal 02-VT (đồng bộ trang Xuất).
  const [voucherPreview, setVoucherPreview] = useState<OutboundVoucherApi | null>(null);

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
          (statusFilter === undefined ||
            (item.status === 'PLANNED' ? 'IN_PROGRESS' : item.status) === statusFilter) &&
          `${item.code} ${item.name} ${item.contractNumber ?? ''}`
            .toLocaleLowerCase('vi')
            .includes(search.trim().toLocaleLowerCase('vi')),
      ),
    [rows, statusFilter, search],
  );

  const projectVouchers = useMemo(
    () =>
      detail
        ? vouchers.filter((voucher) => voucher.projectId === detail.id)
        : [],
    [vouchers, detail],
  );

  // BA 2026-11-29: nạp vật tư của công trình khi mở drawer chi tiết.
  // Lỗi KHÔNG chặn xem phiếu xuất — chỉ hiện bảng rỗng.
  useEffect(() => {
    if (!detail) {
      setProjectMaterials([]);
      return;
    }
    let cancelled = false;
    setMaterialsLoading(true);
    void fetchProjectMaterials(detail.id)
      .then((rows) => {
        if (!cancelled) setProjectMaterials(rows);
      })
      .catch(() => {
        if (!cancelled) setProjectMaterials([]);
      })
      .finally(() => {
        if (!cancelled) setMaterialsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detail]);

  function edit(item: ProjectSiteApi | null) {
    form.resetFields();
    if (!item) {
      form.setFieldsValue({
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
        status: values.status ?? null,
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
      title: 'THAO TÁC',
      width: 120,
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
          <Form.Item label="Địa chỉ" name="address" rules={[{ max: 500, message: 'Tối đa 500 ký tự' }]}>
            <Input.TextArea maxLength={500} rows={2} />
          </Form.Item>
          <Form.Item label="Mô tả" name="description" rules={[{ max: 1000, message: 'Tối đa 1000 ký tự' }]}>
            <Input.TextArea maxLength={1000} rows={3} />
          </Form.Item>
        </Form>
      </Drawer>

      {/*
        BA 2026-11-29 — Drawer chi tiết công trình được LÀM LỚI + dễ đọc:
        - rộng 1080px, chữ/ô lớn hơn (kế toán cần đọc nhanh).
        - Thêm bảng "Vật tư đã nhập / xuất" (trả lời câu hỏi "công trình này
          họ nhập gì?"), kèm số lượng còn thu hồi được.
        - Số phiếu xuất bấm được → mở phiếu 02-VT đồng bộ trang Xuất/Journal.
      */}
      <Drawer
        title={
          <div className="pm-detail-head">
            <div>
              <div className="pm-detail-code">{detail?.code ?? ''}</div>
              <div className="pm-detail-name">{detail?.name ?? ''}</div>
            </div>
            {detail && (
              <Tag bordered={false} color={STATUS_COLOR[detail.status ?? '']}>
                {STATUS_LABEL[detail.status ?? ''] ?? detail.status ?? '—'}
              </Tag>
            )}
          </div>
        }
        open={Boolean(detail)}
        onClose={() => setDetail(undefined)}
        width="min(1080px, 100vw)"
        styles={{ body: { padding: 20 } }}
      >
        {detail && (
          <div className="pm-detail">
            <Descriptions
              column={{ xs: 1, sm: 2, lg: 3 }}
              bordered
              size="middle"
              className="pm-detail-descriptions"
              items={[
                { key: 'code', label: 'Mã công trình', children: detail.code },
                { key: 'name', label: 'Tên công trình', children: detail.name },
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
                { key: 'description', label: 'Mô tả', children: detail.description || '—' },
              ]}
            />

            <section className="pm-detail-section">
              <h3 className="pm-detail-title">
                Vật tư đã nhập / xuất
                <span className="pm-detail-count">
                  {projectMaterials.length} vật tư
                </span>
              </h3>
              <Table<ProjectMaterialApi>
                rowKey="materialCode"
                size="middle"
                loading={materialsLoading}
                dataSource={projectMaterials}
                pagination={{ pageSize: 8, showSizeChanger: false }}
                locale={{
                  emptyText: 'Công trình chưa có vật tư nào được nhập hoặc xuất.',
                }}
                scroll={{ x: 860 }}
                columns={[
                  {
                    title: 'MÃ VẬT TƯ',
                    dataIndex: 'materialCode',
                    width: 160,
                    render: (value: string, row) => (
                      <div>
                        <div className="pm-material-code">{value}</div>
                        {row.materialName && (
                          <div className="pm-material-name">{row.materialName}</div>
                        )}
                      </div>
                    ),
                  },
                  {
                    title: 'ĐVT',
                    dataIndex: 'unit',
                    width: 80,
                    render: (value?: string) => value || '—',
                  },
                  {
                    title: 'ĐÃ XUẤT',
                    dataIndex: 'issuedQuantity',
                    width: 120,
                    align: 'right',
                    render: (value: string) => (
                      <b className="pm-qty-out">{Number(value).toLocaleString('vi-VN')}</b>
                    ),
                  },
                  {
                    title: 'ĐÃ NHẬP',
                    dataIndex: 'receivedQuantity',
                    width: 120,
                    align: 'right',
                    render: (value: string) => (
                      <b className="pm-qty-in">{Number(value).toLocaleString('vi-VN')}</b>
                    ),
                  },
                  {
                    title: 'ĐÃ THU HỒI',
                    dataIndex: 'returnedQuantity',
                    width: 130,
                    align: 'right',
                    render: (value: string) => (
                      <span className="pm-qty-returned">
                        {Number(value).toLocaleString('vi-VN')}
                      </span>
                    ),
                  },
                  {
                    title: 'CÒN THU HỒI ĐƯỢC',
                    dataIndex: 'recoverableQuantity',
                    width: 170,
                    align: 'right',
                    render: (value: string) => {
                      const remaining = Number(value);
                      return remaining > 0 ? (
                        <Tag bordered={false} color="processing">
                          {remaining.toLocaleString('vi-VN')}
                        </Tag>
                      ) : (
                        <span className="pm-qty-none">—</span>
                      );
                    },
                  },
                  {
                    title: 'SỐ PHIẾU',
                    key: 'docs',
                    width: 120,
                    render: (_, row) => (
                      <span className="pm-doc-count">
                        {row.issueCount ?? 0} xuất · {row.receiptCount ?? 0} nhập
                      </span>
                    ),
                  },
                ]}
              />
            </section>

            <section className="pm-detail-section">
              <h3 className="pm-detail-title">
                Phiếu xuất của công trình
                <span className="pm-detail-count">{projectVouchers.length} phiếu</span>
              </h3>
              <Table
                rowKey="id"
                size="middle"
                dataSource={projectVouchers}
                pagination={{ pageSize: 8, showSizeChanger: false }}
                locale={{ emptyText: 'Công trình chưa có phiếu xuất' }}
                scroll={{ x: 620 }}
                columns={[
                  {
                    title: 'SỐ PHIẾU',
                    dataIndex: 'issueNumber',
                    width: 170,
                    render: (value: string | null, row) => (
                      <Button
                        type="link"
                        style={{ padding: 0, fontWeight: 700 }}
                        onClick={() => setVoucherPreview(row)}
                      >
                        {value || row.id.slice(0, 8).toUpperCase()}
                      </Button>
                    ),
                  },
                  {
                    title: 'NGÀY',
                    dataIndex: 'issueDate',
                    width: 130,
                    render: (value: string | null) =>
                      value ? toDisplayDate(value.slice(0, 10)) : '—',
                  },
                  {
                    title: 'TRẠNG THÁI',
                    dataIndex: 'status',
                    width: 140,
                    render: (value: string) => {
                      const meta = VOUCHER_STATUS_LABEL[value] ?? { text: value, color: 'default' };
                      return (
                        <Tag bordered={false} color={meta.color}>
                          {meta.text}
                        </Tag>
                      );
                    },
                  },
                  {
                    title: 'KHO',
                    dataIndex: 'warehouseCode',
                    width: 150,
                    render: (value: string | null | undefined, row) =>
                      value || row.warehouseName || '—',
                  },
                  {
                    title: 'SỐ DÒNG',
                    dataIndex: 'lines',
                    width: 100,
                    align: 'right',
                    render: (lines: { id: string }[]) => lines?.length ?? 0,
                  },
                ]}
              />
            </section>
          </div>
        )}
      </Drawer>

      {/*
        Modal xem phiếu xuất 02-VT — dùng CHUNG khung với trang Xuất kho và
        Nhật Ký (components/VoucherPrint02VT) để kế toán dễ đối chiếu.
      */}
      <Modal
        title={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ lineHeight: 1.3 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#0e3a62' }}>
                Phiếu xuất kho {voucherPreview?.issueNumber ? `· ${voucherPreview.issueNumber}` : ''}
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: '#6b879e', marginTop: 2 }}>
                Mẫu in 02-VT — chi tiết phiếu xuất của công trình
              </div>
            </div>
            <Space className="voucher-no-print">
              {voucherPreview && (
                <span
                  style={{
                    padding: '5px 12px',
                    borderRadius: 999,
                    background: (VOUCHER_STATUS_LABEL[voucherPreview.status] ?? { color: '#64748b' }).color === 'success'
                      ? '#e7f6ee'
                      : '#eef1f4',
                    color: (VOUCHER_STATUS_LABEL[voucherPreview.status] ?? { color: '#64748b' }).color,
                    fontSize: 12,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {(VOUCHER_STATUS_LABEL[voucherPreview.status] ?? { text: voucherPreview.status }).text}
                </span>
              )}
              <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()}>
                In phiếu
              </Button>
            </Space>
          </div>
        }
        open={Boolean(voucherPreview)}
        onCancel={() => setVoucherPreview(null)}
        footer={null}
        width={1180}
        centered
        styles={{
          body: {
            maxHeight: '78vh',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: 16,
            background: '#eef3f8',
          },
        }}
      >
        <style>{`
          @media print {
            body * { visibility: hidden; }
            .voucher-02vt, .voucher-02vt * { visibility: visible; }
            .voucher-02vt { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
            .voucher-no-print { display: none !important; }
          }
        `}</style>
        {voucherPreview ? (
          <div
            style={{
              background: '#fff',
              borderRadius: 24,
              padding: 24,
              boxShadow: '0 1px 6px rgb(15 60 107 / 8%)',
              overflowX: 'auto',
            }}
          >
            <VoucherPrint02VT
              kind="outbound"
              documentNumber={voucherPreview.issueNumber ?? undefined}
              documentDate={voucherPreview.issueDate ?? undefined}
              createdAt={voucherPreview.createdAt}
              partyName={
                voucherPreview.recipientName ??
                voucherPreview.projectName ??
                voucherPreview.projectCode ??
                undefined
              }
              warehouse={voucherPreview.warehouseCode ?? undefined}
              reason={
                voucherPreview.projectCode
                  ? `Xuất cho công trình ${voucherPreview.projectCode}${
                      voucherPreview.projectName ? ` — ${voucherPreview.projectName}` : ''
                    }`
                  : undefined
              }
              location={voucherPreview.projectCode ?? undefined}
              creatorName={voucherPreview.createdByName ?? '—'}
              lines={voucherPreview.lines.map((line) => ({
                materialName: line.materialName ?? undefined,
                materialCode: line.materialCode,
                unit: line.materialUnit ?? undefined,
                quantityOrdered: Number(line.quantity),
                quantityActual: Number(line.quantity),
              }))}
            />
          </div>
        ) : (
          <Empty description="Chọn một phiếu xuất để xem chi tiết" />
        )}
      </Modal>
    </section>
  );
}

/** Định dạng ngày ISO sang DD/MM/YYYY (đồng bộ các màn khác). */
function toDisplayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

function isFormValidationError(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { errorFields?: unknown }).errorFields)
  );
}
