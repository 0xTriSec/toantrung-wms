import { useEffect, useState } from 'react';
import { Form, Input, Button, Alert } from 'antd';
import { useNavigate } from 'react-router-dom';
import AuthLayout from './AuthLayout';
import { api } from '../../services/api';
import { useAuth } from './AuthContext';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';
import { ROUTES } from '../../routes/paths';

export default function ChangePasswordPage() {
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  // Tiêu đề tab theo trang.
  useEffect(() => {
    document.title = 'Đổi mật khẩu | Toàn Trung WMS';
  }, []);

  const onFinish = async (v: { currentPassword: string; newPassword: string; confirmPassword: string }) => {
    setErr('');
    setLoading(true);
    try {
      // Chỉ gửi 2 trường máy chủ yêu cầu, trường nhập lại chỉ kiểm tra ở phía trình duyệt.
      await api.post('/auth/change-password', {
        currentPassword: v.currentPassword,
        newPassword: v.newPassword,
      });
      await logout();
      nav(ROUTES.login);
    } catch (e: unknown) {
      if (isNetworkError(e)) {
        setErr(networkMessage());
      } else {
        const { status, code } = toApiError(e);
        // Không viết cứng độ dài tối thiểu, hiển thị đúng thông báo máy chủ trả về.
        setErr(authErrorMessage(status, code, 'Đổi mật khẩu thất bại'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <h2 className="auth-card-title">Đổi mật khẩu bắt buộc</h2>
      <p className="auth-card-subtitle">
        {user ? (
          <>
            Tài khoản <b>{user.username}</b> phải đổi mật khẩu trước khi tiếp tục.
          </>
        ) : (
          'Bạn phải đổi mật khẩu trước khi tiếp tục.'
        )}
      </p>
      <p className="auth-hint">Mật khẩu mới phải khác mật khẩu hiện tại và không trùng tên đăng nhập.</p>
      {err && <Alert type="error" message={err} style={{ marginTop: 16 }} role="alert" />}
      <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
        <Form.Item
          label="Mật khẩu hiện tại"
          name="currentPassword"
          rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}
        >
          <Input.Password id="currentPassword" autoComplete="current-password" autoFocus />
        </Form.Item>
        <Form.Item
          label="Mật khẩu mới"
          name="newPassword"
          rules={[{ required: true, message: 'Vui lòng nhập mật khẩu mới' }]}
        >
          <Input.Password id="newPassword" autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          label="Nhập lại mật khẩu mới"
          name="confirmPassword"
          dependencies={['newPassword']}
          rules={[
            { required: true, message: 'Vui lòng nhập lại mật khẩu mới' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                return Promise.reject(new Error('Mật khẩu nhập lại chưa khớp.'));
              },
            }),
          ]}
        >
          <Input.Password id="confirmPassword" autoComplete="new-password" />
        </Form.Item>
        <Form.Item style={{ marginBottom: 0 }}>
          <Button type="primary" htmlType="submit" block loading={loading} disabled={loading}>
            Đổi mật khẩu
          </Button>
        </Form.Item>
      </Form>
    </AuthLayout>
  );
}
