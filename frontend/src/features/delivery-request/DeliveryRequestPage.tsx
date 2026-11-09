import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import datePickerVi from 'antd/es/date-picker/locale/vi_VN';
import { Alert, Button, Card, DatePicker, Descriptions, Empty, Form, Grid, Input, InputNumber, Modal, Select, Space, Table, Tag, Typography, message } from 'antd';
import { DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { useAuth } from '../auth/AuthContext';
import { changeRequestStatus, createRequest, readRequests, type DeliveryRequest, type RequestLine, type RequestStatus } from './deliveryRequestStorage';
import './delivery-request.css';

const statusLabels = {
  new: 'Vừa tạo',
  delivering: 'Đang giao',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
};
const statusColors = { new: 'default', delivering: 'blue', completed: 'green', cancelled: 'red' };
interface FormValues {
  supplier: string;
  requestedDate: Dayjs;
  expectedDate: Dayjs;
  warehouse: string;
  note?: string;
  lines: RequestLine[];
}

export default function DeliveryRequestPage() {
  const { user } = useAuth();
  const role = user?.role;
  const canManage = user?.permissions.includes('inbound:manage') &&
    ['WAREHOUSE_ACCOUNTANT', 'GENERAL_ACCOUNTANT'].includes(role ?? '');
  const screens = Grid.useBreakpoint();
  const [requests, setRequests] = useState<DeliveryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<RequestStatus>();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<DeliveryRequest | null>(null);
  const [cancelling, setCancelling] = useState<DeliveryRequest | null>(null);
  const [reason, setReason] = useState('');
  const [form] = Form.useForm<FormValues>();
  const [messageApi, context] = message.useMessage();

  function load() {
    try {
      setRequests(readRequests());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(load, []);

  function update(item: DeliveryRequest, next: 'delivering' | 'completed' | 'cancelled') {
    if (!canManage) return;
    try {
      changeRequestStatus(item, next, reason);
      setCancelling(null);
      setReason('');
      load();
      messageApi.success(next === 'delivering'
        ? 'Đã chuyển yêu cầu sang trạng thái đang giao.'
        : next === 'completed'
          ? 'Đã hoàn thành yêu cầu giao hàng.'
          : 'Đã hủy yêu cầu.');
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : 'Không lưu được thay đổi.');
    }
  }

  async function save() {
    if (!canManage) return;
    try {
      const values = await form.validateFields();
      setSaving(true);
      createRequest({
        ...values, requestedDate: values.requestedDate.format('YYYY-MM-DD'),
        expectedDate: values.expectedDate.format('YYYY-MM-DD'), note: values.note?.trim() ?? '',
      });
      setCreating(false);
      load();
      messageApi.success('Đã lưu yêu cầu nháp.');
    } catch (cause) {
      if (cause instanceof Error) messageApi.error(cause.message);
    } finally {
      setSaving(false);
    }
  }

  const keyword = search.trim().toLocaleLowerCase('vi');
  const filtered = requests.filter(item => (!status || item.status === status) &&
    [item.code, item.supplier, ...item.lines.map(line => line.materialCode)]
      .some(value => value.toLocaleLowerCase('vi').includes(keyword)));

  return (
    <section className="delivery-request">
      {context}
      <div className="delivery-request-header">
        <div>
          <Typography.Title level={2}>Yêu cầu giao hàng</Typography.Title>
          <Typography.Text type="secondary">Lập yêu cầu nhà cung cấp giao vật tư cho kho.</Typography.Text>
        </div>
        <Space wrap>
          <Link to="/inbound-voucher">Về danh sách phiếu nhập</Link>
          <Button type="primary" icon={<PlusOutlined />} disabled={!canManage || !!error} onClick={() => {
            form.resetFields();
            setCreating(true);
          }}>Tạo yêu cầu</Button>
        </Space>
      </div>
      <Card className="delivery-request-card">
        <Space wrap className="delivery-request-filters">
          <Input.Search aria-label="Tìm yêu cầu" allowClear placeholder="Tìm mã yêu cầu, NCC, vật tư" value={search}
            onChange={event => setSearch(event.target.value)} size="middle" style={{ width: screens.sm ? 280 : '100%', height: 38, fontSize: 13.5 }} />
          <Select allowClear placeholder="Trạng thái" value={status} onChange={setStatus} size="middle" style={{ width: 160, height: 38, fontSize: 13.5 }}
            options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))} />
          <Button size="middle" style={{ height: 38, fontSize: 13.5, fontWeight: 600 }} icon={<ReloadOutlined />} onClick={load}>Làm mới</Button>
        </Space>
        {error && <Alert showIcon type="error" message={error} />}
        <Table rowKey="id" loading={loading} dataSource={error ? [] : filtered} scroll={{ x: 1080 }}
          locale={{ emptyText: <Empty description={error ? 'Dữ liệu chưa tải được' : 'Không có yêu cầu phù hợp'} /> }}
          pagination={{ pageSize: 8, showTotal: total => `Tổng ${total} yêu cầu` }}
          columns={[
            { title: 'Mã yêu cầu', dataIndex: 'code', width: 168, ellipsis: true },
            { title: 'Nhà cung cấp', dataIndex: 'supplier', width: 250, ellipsis: true },
            { title: 'Dự kiến giao', dataIndex: 'expectedDate', width: 122, render: value => dayjs(value).format('DD/MM/YYYY') },
            { title: 'Kho', dataIndex: 'warehouse', width: 84 },
            { title: 'Số dòng', width: 84, align: 'center', render: (_, item) => item.lines.length },
            { title: 'Trạng thái', width: 128, render: (_, item) => <Tag color={statusColors[item.status]}>{statusLabels[item.status]}</Tag> },
            { title: 'Thao tác', width: 210, fixed: 'right', render: (_, item) => <Space wrap size={4} className="delivery-request-actions">
              <Button type="link" onClick={() => setSelected(item)}>Xem</Button>
              {canManage && !error && item.status === 'new' && <Button type="link" onClick={() => update(item, 'delivering')}>Bắt đầu giao</Button>}
              {canManage && !error && item.status === 'delivering' && <Button type="link" onClick={() => update(item, 'completed')}>Hoàn thành</Button>}
              {canManage && !error && !['completed', 'cancelled'].includes(item.status) && <Button danger type="link" onClick={() => {
                setReason(''); setCancelling(item);
              }}>Hủy</Button>}
            </Space> },
          ]} />
      </Card>
      <Modal title="Tạo yêu cầu giao hàng" open={creating} width={900} onCancel={() => setCreating(false)}
        onOk={save} okText="Lưu nháp" cancelText="Đóng" confirmLoading={saving} destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ requestedDate: dayjs(), lines: [{}] }}>
          <div className="delivery-request-form">
            <Form.Item name="supplier" label="Mã và tên nhà cung cấp" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập mã và tên nhà cung cấp.' }]}>
              <Input maxLength={150} placeholder="M-DEMO01 · Nhà cung cấp mẫu" />
            </Form.Item>
            <Form.Item name="warehouse" label="Kho nhận" rules={[{ required: true, message: 'Vui lòng chọn kho nhận.' }]}>
              <Select options={['KCTY', 'KHOTP', 'THUHOI'].map(value => ({ value, label: value }))} />
            </Form.Item>
            <Form.Item name="requestedDate" label="Ngày yêu cầu" rules={[{ required: true, message: 'Vui lòng chọn ngày yêu cầu.' }]}>
              <DatePicker locale={datePickerVi} placeholder="Chọn ngày" format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="expectedDate" label="Ngày dự kiến giao" dependencies={['requestedDate']} rules={[
              { required: true, message: 'Chọn ngày dự kiến giao' },
              ({ getFieldValue }) => ({ validator(_, value: Dayjs) {
                return !value || !getFieldValue('requestedDate') || !value.isBefore(getFieldValue('requestedDate'), 'day')
                  ? Promise.resolve() : Promise.reject(new Error('Ngày giao phải từ ngày yêu cầu trở đi.'));
              } }),
            ]}><DatePicker locale={datePickerVi} placeholder="Chọn ngày" format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          </div>
          <Form.List name="lines" rules={[{ validator: (_, lines) => lines?.length
            ? Promise.resolve() : Promise.reject(new Error('Thêm ít nhất một vật tư.')) }]}>
            {(fields, { add, remove }, { errors }) => <>
              {fields.map(field => <div className="delivery-request-line" key={field.key}>
                <Form.Item name={[field.name, 'materialCode']} label="Mã vật tư" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập mã vật tư.' }]}><Input maxLength={80} /></Form.Item>
                <Form.Item name={[field.name, 'materialName']} label="Tên vật tư" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên vật tư.' }]}><Input maxLength={150} /></Form.Item>
                <Form.Item name={[field.name, 'unit']} label="ĐVT" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập đơn vị tính.' }]}><Input maxLength={30} /></Form.Item>
                <Form.Item name={[field.name, 'quantity']} label="Số lượng" rules={[{ required: true, message: 'Vui lòng nhập số lượng.' }, {
                  validator: (_, value) => value == null || (Number.isFinite(value) && value > 0)
                    ? Promise.resolve() : Promise.reject(new Error('Số lượng phải lớn hơn 0.')),
                }]}><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
                <Button danger icon={<DeleteOutlined />} aria-label="Xóa dòng vật tư" onClick={() => remove(field.name)} />
              </div>)}
              <Form.ErrorList errors={errors} />
              <Button icon={<PlusOutlined />} onClick={() => add({})}>Thêm vật tư</Button>
            </>}
          </Form.List>
          <Form.Item name="note" label="Ghi chú" style={{ marginTop: 16 }}><Input.TextArea maxLength={500} rows={2} showCount /></Form.Item>
        </Form>
      </Modal>
      <Modal title="Chi tiết yêu cầu giao hàng" open={!!selected} onCancel={() => setSelected(null)} footer={null} width={800}>
        {selected && <>
          <Descriptions bordered column={screens.sm ? 2 : 1} items={[
            { key: 'code', label: 'Mã', children: selected.code },
            { key: 'supplier', label: 'NCC', children: selected.supplier },
            { key: 'date', label: 'Ngày yêu cầu', children: dayjs(selected.requestedDate).format('DD/MM/YYYY') },
            { key: 'expected', label: 'Dự kiến giao', children: dayjs(selected.expectedDate).format('DD/MM/YYYY') },
            { key: 'warehouse', label: 'Kho nhận', children: selected.warehouse },
            { key: 'status', label: 'Trạng thái', children: statusLabels[selected.status] },
            { key: 'note', label: 'Ghi chú', children: selected.note || '—' },
            ...(selected.cancelReason ? [{ key: 'reason', label: 'Lý do hủy', children: selected.cancelReason }] : []),
          ]} />
          <Table dataSource={selected.lines.map((line, index) => ({ ...line, key: index }))} pagination={false} scroll={{ x: 500 }}
            columns={[{ title: 'Mã vật tư', dataIndex: 'materialCode' }, { title: 'Tên', dataIndex: 'materialName' },
              { title: 'ĐVT', dataIndex: 'unit' }, { title: 'Số lượng', dataIndex: 'quantity' }]} />
        </>}
      </Modal>
      <Modal title="Hủy yêu cầu" open={!!cancelling} onCancel={() => setCancelling(null)}
        onOk={() => cancelling && update(cancelling, 'cancelled')} okText="Xác nhận hủy" cancelText="Đóng"
        okButtonProps={{ danger: true, disabled: !reason.trim() }}>
        <Input.TextArea aria-label="Lý do hủy" placeholder="Nhập lý do hủy" value={reason}
          onChange={event => setReason(event.target.value)} maxLength={500} showCount />
      </Modal>
    </section>
  );
}
