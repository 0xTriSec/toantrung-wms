import { useState } from 'react';
import { Form, Input, Button, Card, Alert } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from './AuthContext';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';
import { ROUTES } from '../../routes/paths';

export default function ChangePasswordPage() {
  const nav = useNavigate();
  const { logout } = useAuth();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const onFinish = async (v: { currentPassword: string; newPassword: string }) => {
    setErr('');
    setLoading(true);
    try {
      await api.post('/auth/change-password', v);
      await logout();
      nav(ROUTES.login);
    } catch (e: unknown) {
      if (isNetworkError(e)) {
        setErr(networkMessage());
      } else {
        const { status, code } = toApiError(e);
        setErr(authErrorMessage(status, code, 'Đổi mật khẩu thất bại'));
      }
    } finally {
      setLoading(false);
    }
  };
  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 80 }}>
      <Card style={{ width: 400 }} title="Đổi mật khẩu">
        {err && <Alert type="error" message={err} style={{ marginBottom: 12 }} />}
        <Form layout="vertical" onFinish={onFinish}>
          <Form.Item label="Mật khẩu hiện tại" name="currentPassword" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item label="Mật khẩu mới (tối thiểu 10 ký tự)" name="newPassword" rules={[{ required: true, min: 10, message: 'Mật khẩu mới tối thiểu 10 ký tự' }]}>
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>Đổi mật khẩu</Button>
        </Form>
      </Card>
    </div>
  );
}
