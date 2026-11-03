import { useState } from 'react';
import { Form, Input, Button, Card, Typography, Alert } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';
import { ROUTES } from '../../routes/paths';

const { Title } = Typography;

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const onFinish = async (v: { username: string; password: string }) => {
    setErr('');
    setLoading(true);
    try {
      const user = await login(v.username.trim(), v.password);
      if (user.mustChangePassword) nav(ROUTES.changePassword);
      else nav(ROUTES.dashboard);
    } catch (e: unknown) {
      if (isNetworkError(e)) {
        setErr(networkMessage());
      } else {
        const { status, code } = toApiError(e);
        setErr(authErrorMessage(status, code, 'Đăng nhập thất bại. Vui lòng thử lại.'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 80 }}>
      <Card style={{ width: 400 }}>
        <Title level={3}>Đăng nhập kho Toàn Trung</Title>
        {err && <Alert type="error" message={err} style={{ marginBottom: 12 }} />}
        <Form layout="vertical" onFinish={onFinish}>
          <Form.Item label="Tên đăng nhập" name="username" rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập' }]}>
            <Input autoComplete="username" />
          </Form.Item>
          <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>Đăng nhập</Button>
        </Form>
        <div style={{ marginTop: 12 }}><Link to={ROUTES.forgotPassword}>Quên mật khẩu</Link></div>
      </Card>
    </div>
  );
}
