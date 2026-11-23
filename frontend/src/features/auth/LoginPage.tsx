import { useEffect, useState } from 'react';
import { Form, Input, Button, Alert } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import AuthLayout from './AuthLayout';
import { BRAND } from './brand';
import { toApiError, authErrorMessage, isNetworkError, networkMessage } from './authErrors';
import { ROUTES } from '../../routes/paths';
import { DASHBOARD_PERMISSIONS } from './guards';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  // Trạng thái Caps Lock để cảnh báo nhẹ ở ô mật khẩu.
  const [capsOn, setCapsOn] = useState(false);

  // Tiêu đề tab theo trang.
  useEffect(() => {
    document.title = 'Đăng nhập | Toàn Trung WMS';
  }, []);

  const onFinish = async (v: { username: string; password: string }) => {
    setErr('');
    setLoading(true);
    try {
      const user = await login(v.username.trim(), v.password);
      // GĐ2 vá rò rỉ NCC: cùng luật với resolveHomeRoute — NCC chỉ có supplier-order:view-own -> /supplier-orders.
      if (user.mustChangePassword) nav(ROUTES.changePassword);
      else if (
        (user.permissions ?? []).includes('supplier-order:view-own') &&
        !DASHBOARD_PERMISSIONS.some((c) => (user.permissions ?? []).includes(c))
      ) nav(ROUTES.supplierOrders);
      else if ((user.permissions ?? []).includes('journal:view')) nav(ROUTES.inventoryJournalIn);
      else if ((user.permissions ?? []).includes('stock:view')) nav(ROUTES.inventory);
      else if ((user.permissions ?? []).includes('stocktake:manage')) nav(ROUTES.stocktake);
      else if ((user.permissions ?? []).includes('catalog:view')) nav(ROUTES.materialCatalog);
      else if ((user.permissions ?? []).includes('report:export')) nav(ROUTES.reports);
      else if ((user.permissions ?? []).includes('outbound:view')) nav(ROUTES.outbound);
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
    <AuthLayout>
      <h2 className="auth-card-title">{BRAND.loginTitle}</h2>
      <p className="auth-card-subtitle">{BRAND.loginSubtitle}</p>
      {err && <Alert type="error" message={err} style={{ marginTop: 16 }} role="alert" />}
      <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
        <Form.Item
          label="Tên đăng nhập"
          name="username"
          rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập' }]}
        >
          {/* Tự động focus để nhập ngay bằng bàn phím */}
          <Input id="username" autoComplete="username" autoFocus />
        </Form.Item>
        <Form.Item
          label="Mật khẩu"
          name="password"
          rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
        >
          <Input.Password
            id="password"
            autoComplete="current-password"
            onKeyUp={(e) => {
              // getModifierState có trên sự kiện bàn phím của React
              const on = (e as unknown as { getModifierState?: (k: string) => boolean }).getModifierState?.('CapsLock') ?? false;
              setCapsOn(on);
            }}
            onBlur={() => setCapsOn(false)}
          />
        </Form.Item>
        {capsOn && <p className="auth-caps">Bạn đang bật Caps Lock.</p>}
        <div className="auth-forgot-row">
          <Link to={ROUTES.forgotPassword}>Quên mật khẩu</Link>
        </div>
        <Form.Item style={{ marginBottom: 0 }}>
          <Button type="primary" htmlType="submit" block loading={loading} disabled={loading}>
            Đăng nhập
          </Button>
        </Form.Item>
      </Form>
      <p className="auth-contact">{BRAND.contactLine}</p>
    </AuthLayout>
  );
}
