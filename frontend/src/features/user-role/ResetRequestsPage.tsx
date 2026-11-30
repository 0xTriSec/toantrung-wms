import { useEffect, useMemo, useState } from 'react';
import { Table, Button, Space, message, Tag, Modal, Form, Input, Select, Tooltip, Typography } from 'antd';
import { api } from '../../services/api';
import { toApiError, authErrorMessage } from '../auth/authErrors';

interface ResetRow {
  id: string;
  username: string;
  status: string;
  requestedAt: string;
  requestIp?: string | null;
  decidedAt?: string | null;
  decidedBy?: string | null;
  decidedByName?: string | null;
  rejectReason?: string | null;
}

function errMsg(e: unknown, fallback: string) {
  const { status, code, message: msg } = toApiError(e);
  const mapped = authErrorMessage(status, code, msg ?? fallback);
  return msg && mapped !== msg ? `${mapped} (${msg})` : mapped;
}

/** Nhãn tiếng Việt cho trạng thái yêu cầu cấp lại mật khẩu. */
const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
};

const STATUS_COLOR: Record<string, string> = {
  PENDING: 'gold',
  APPROVED: 'green',
  REJECTED: 'red',
};

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Đã từ chối' },
];

function formatDateTime(v?: string | null) {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN');
}

export default function ResetRequestsPage() {
  const [data, setData] = useState<ResetRow[]>([]);
  const [loading, setLoading] = useState(false);
  // Mặc định hiện TẤT CẢ (chờ duyệt + đã duyệt + đã từ chối) để tra được lịch sử.
  const [status, setStatus] = useState<string>('ALL');

  const load = async (st: string) => {
    setLoading(true);
    try {
      const params = st && st !== 'ALL' ? { status: st } : {};
      const res = await api.get('/users/password-reset-requests', { params });
      setData(res.data);
    } catch {
      message.error('Tải danh sách thất bại');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(status); }, [status]);

  const approve = async (id: string) => {
    try {
      const res = await api.post(`/users/password-reset-requests/${id}/approve`);
      message.success(`Mật khẩu tạm (chỉ hiện 1 lần): ${res.data.temporaryPassword}`, 10);
      await load(status);
    } catch (e: unknown) {
      message.error(errMsg(e, 'Duyệt thất bại'));
    }
  };

  const [rejectRow, setRejectRow] = useState<ResetRow | null>(null);
  const [rejectForm] = Form.useForm();

  const reject = async (v: { reason?: string }) => {
    if (!rejectRow) return;
    try {
      await api.post(`/users/password-reset-requests/${rejectRow.id}/reject`, { reason: v.reason });
      message.success('Đã từ chối');
      setRejectRow(null);
      rejectForm.resetFields();
      await load(status);
    } catch (e: unknown) {
      message.error(errMsg(e, 'Từ chối thất bại'));
    }
  };

  // Sắp xếp: yêu cầu chờ duyệt lên trên, sau đó mới nhất trước.
  const rows = useMemo(() => {
    const weight = (s: string) => (s === 'PENDING' ? 0 : s === 'APPROVED' ? 1 : 2);
    return [...data].sort((a, b) => {
      const w = weight(a.status) - weight(b.status);
      if (w !== 0) return w;
      return new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime();
    });
  }, [data]);

  const pendingCount = useMemo(() => data.filter((r) => r.status === 'PENDING').length, [data]);

  return (
    <div className="reset-requests-page" style={{ padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Yêu cầu cấp lại mật khẩu (Kế toán tổng hợp duyệt)</h2>
        <Space wrap>
          <Typography.Text type="secondary">Lọc trạng thái:</Typography.Text>
          <Select
            value={status}
            onChange={setStatus}
            options={STATUS_OPTIONS}
            style={{ width: 170 }}
            allowClear={false}
          />
        </Space>
      </div>

      {pendingCount > 0 && (
        <Typography.Paragraph type="warning" style={{ marginBottom: 12 }}>
          Có <b>{pendingCount}</b> yêu cầu đang chờ duyệt.
        </Typography.Paragraph>
      )}

      <Table
        rowKey="id"
        loading={loading}
        dataSource={rows}
        className="al-table reset-requests-table"
        size="middle"
        pagination={{ pageSize: 10, showSizeChanger: false }}
        locale={{ emptyText: 'Không có yêu cầu nào' }}
        columns={[
          { title: 'Tên đăng nhập', dataIndex: 'username', width: 180 },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            width: 130,
            render: (s: string) => (
              <Tag color={STATUS_COLOR[s] ?? 'default'}>{STATUS_LABEL[s] ?? s}</Tag>
            ),
          },
          {
            title: 'Thời gian gửi',
            dataIndex: 'requestedAt',
            width: 190,
            render: (v: string) => formatDateTime(v),
          },
          {
            title: 'Người xử lý',
            dataIndex: 'decidedBy',
            width: 170,
            render: (_: unknown, r: ResetRow) =>
              r.decidedBy ? (
                <Tooltip title={r.decidedByName ? `${r.decidedByName} (${r.decidedBy})` : r.decidedBy}>
                  <span>{r.decidedBy}</span>
                </Tooltip>
              ) : (
                <Typography.Text type="secondary">—</Typography.Text>
              ),
          },
          {
            title: 'Thời gian xử lý',
            dataIndex: 'decidedAt',
            width: 190,
            render: (v: string | null | undefined) => formatDateTime(v),
          },
          {
            title: 'Lý do từ chối',
            dataIndex: 'rejectReason',
            render: (v: string | null | undefined, r: ResetRow) =>
              v ? (
                <Tooltip title={v}>
                  <Typography.Text style={{ color: '#cf1322' }}>{v}</Typography.Text>
                </Tooltip>
              ) : r.status === 'REJECTED' ? (
                <Typography.Text type="secondary">(không ghi lý do)</Typography.Text>
              ) : (
                <Typography.Text type="secondary">—</Typography.Text>
              ),
          },
          {
            title: 'Thao tác',
            width: 360,
            render: (_: unknown, r: ResetRow) =>
              r.status === 'PENDING' ? (
                <Space wrap={false} size={8} className="al-user-actions">
                  <Button type="primary" size="middle" onClick={() => approve(r.id)}>Duyệt + cấp mật khẩu tạm</Button>
                  <Button
                    size="middle"
                    danger
                    onClick={() => { setRejectRow(r); rejectForm.resetFields(); }}
                  >
                    Từ chối
                  </Button>
                </Space>
              ) : (
                <Typography.Text type="secondary">Đã xử lý</Typography.Text>
              ),
          },
        ]}
      />

      <Modal
        title={`Từ chối yêu cầu — ${rejectRow?.username ?? ''}`}
        open={!!rejectRow}
        onCancel={() => setRejectRow(null)}
        footer={null}
      >
        <Form form={rejectForm} layout="vertical" onFinish={reject}>
          <Form.Item
            label="Lý do (không bắt buộc)"
            name="reason"
            extra="Lý do sẽ được lưu lại trong lịch sử và hiển thị tại bảng này để tra cứu."
          >
            <Input.TextArea rows={2} placeholder="VD: Chưa xác minh được người yêu cầu" />
          </Form.Item>
          <Button type="primary" danger htmlType="submit" block>Xác nhận từ chối</Button>
        </Form>
      </Modal>
    </div>
  );
}
