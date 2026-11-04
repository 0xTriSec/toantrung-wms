import { useEffect, useState } from 'react';
import { Table, Button, Space, message, Tag, Modal, Form, Input } from 'antd';
import { api } from '../../services/api';
import { toApiError, authErrorMessage } from '../auth/authErrors';

interface ResetRow {
  id: string;
  username: string;
  status: string;
  requestedAt: string;
}

function errMsg(e: unknown, fallback: string) {
  const { status, code, message: msg } = toApiError(e);
  const mapped = authErrorMessage(status, code, msg ?? fallback);
  return msg && mapped !== msg ? `${mapped} (${msg})` : mapped;
}

export default function ResetRequestsPage() {
  const [data, setData] = useState<ResetRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/users/password-reset-requests', { params: { status: 'PENDING' } });
      setData(res.data);
    } catch {
      message.error('Tải danh sách thất bại');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const approve = async (id: string) => {
    try {
      const res = await api.post(`/users/password-reset-requests/${id}/approve`);
      message.success(`Mật khẩu tạm (chỉ hiện 1 lần): ${res.data.temporaryPassword}`, 10);
      await load();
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
      await load();
    } catch (e: unknown) {
      message.error(errMsg(e, 'Từ chối thất bại'));
    }
  };

  return (
    <div style={{ padding: 24 }}>
      <h2>Yêu cầu cấp lại mật khẩu (Kế toán tổng hợp duyệt)</h2>
      <Table rowKey="id" loading={loading} dataSource={data} columns={[
        { title: 'Tên đăng nhập', dataIndex: 'username' },
        { title: 'Trạng thái', dataIndex: 'status', render: (s: string) => <Tag>{s}</Tag> },
        { title: 'Thời gian gửi', dataIndex: 'requestedAt', render: (v: string) => new Date(v).toLocaleString('vi-VN') },
        { title: 'Thao tác', render: (_: unknown, r: ResetRow) => (
          <Space>
            <Button type="primary" size="small" onClick={() => approve(r.id)}>Duyệt + cấp mật khẩu tạm</Button>
            <Button size="small" danger onClick={() => { setRejectRow(r); rejectForm.resetFields(); }}>Từ chối</Button>
          </Space>
        ) },
      ]} />
      <Modal title={`Từ chối yêu cầu — ${rejectRow?.username ?? ''}`} open={!!rejectRow} onCancel={() => setRejectRow(null)} footer={null}>
        <Form form={rejectForm} layout="vertical" onFinish={reject}>
          <Form.Item label="Lý do (không bắt buộc)" name="reason">
            <Input.TextArea rows={2} placeholder="VD: Chưa xác minh được người yêu cầu" />
          </Form.Item>
          <Button type="primary" danger htmlType="submit" block>Xác nhận từ chối</Button>
        </Form>
      </Modal>
    </div>
  );
}
