import { useState } from 'react';
import { Form, Input, Button, Card, Alert } from 'antd';
import { api } from '../../services/api';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';

export default function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const onFinish = async (v: { username: string }) => {
    setErr('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { username: v.username.trim() });
      setDone(true);
    } catch (e: unknown) {
      if (isNetworkError(e)) {
        setErr(networkMessage());
        return;
      }
      const { status, code } = toApiError(e);
      // 429 và mọi lỗi đều hiển thị thống nhất, không lộ tài khoản tồn tại hay không
      setErr(authErrorMessage(status, code, 'Gửi yêu cầu thất bại. Vui lòng thử lại.'));
    } finally {
      setLoading(false);
    }
  };
  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 80 }}>
      <Card style={{ width: 400 }} title="Quên mật khẩu">
        {done
          ? <Alert type="success" message="Yêu cầu đã được gửi đến Kế toán tổng hợp" />
          : (
            <Form layout="vertical" onFinish={onFinish}>
              {err && <Alert type="error" message={err} style={{ marginBottom: 12 }} />}
              <Form.Item label="Tên đăng nhập" name="username" rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập' }]}>
                <Input />
              </Form.Item>
              <Button type="primary" htmlType="submit" block loading={loading}>Gửi yêu cầu</Button>
            </Form>
          )}
      </Card>
    </div>
  );
}
