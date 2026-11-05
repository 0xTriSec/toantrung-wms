import { useEffect, useState } from 'react';
import { Form, Input, Button, Alert } from 'antd';
import { Link } from 'react-router-dom';
import AuthLayout from './AuthLayout';
import { api } from '../../services/api';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';
import { ROUTES } from '../../routes/paths';

export default function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  // Tiêu đề tab theo trang.
  useEffect(() => {
    document.title = 'Quên mật khẩu | Toàn Trung WMS';
  }, []);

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
    <AuthLayout>
      <h2 className="auth-card-title">Quên mật khẩu</h2>
      <p className="auth-card-subtitle">
        Yêu cầu sẽ được gửi đến Kế toán tổng hợp. Mật khẩu tạm do Kế toán tổng hợp cấp sau khi duyệt.
      </p>
      {done ? (
        <>
          {/* Luôn hiện cùng một thông báo, không tiết lộ tên đăng nhập có tồn tại hay không */}
          <Alert
            type="success"
            style={{ marginTop: 16 }}
            message="Yêu cầu đã được ghi nhận. Nếu tên đăng nhập tồn tại, Kế toán tổng hợp sẽ duyệt và cấp mật khẩu tạm."
            role="status"
          />
          <div className="auth-back">
            <Link to={ROUTES.login}>Quay lại đăng nhập</Link>
          </div>
        </>
      ) : (
        <>
          {err && <Alert type="error" message={err} style={{ marginTop: 16 }} role="alert" />}
          <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
            <Form.Item
              label="Tên đăng nhập"
              name="username"
              rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập' }]}
            >
              <Input id="username" autoComplete="username" autoFocus />
            </Form.Item>
            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" block loading={loading} disabled={loading}>
                Gửi yêu cầu
              </Button>
            </Form.Item>
          </Form>
          <div className="auth-back">
            <Link to={ROUTES.login}>Quay lại đăng nhập</Link>
          </div>
        </>
      )}
    </AuthLayout>
  );
}
