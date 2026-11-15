import { Result } from 'antd';
import { Navigate } from 'react-router-dom';
import { useAuth, usePermission } from '../auth/AuthContext';
import Dashboard from './Dashboard';
import SupplierDashboard from './SupplierDashboard';

/**
 * Giao diện mặc định theo quyền thực tế, không chỉ dựa vào tên vai trò.
 * Kiểm tra ROUTES của dự án: đổi BUSINESS_OUTBOUND_PATH nếu route Xuất kho khác /outbound.
 */
const BUSINESS_OUTBOUND_PATH = '/outbound';

export default function DashboardPage() {
  const { user } = useAuth();
  const canViewStock = usePermission('stock:view');
  const canViewOutbound = usePermission('outbound:view');

  if (user?.role === 'SUPPLIER') {
    return <SupplierDashboard />;
  }

  // Kế toán kho, Kế toán tổng hợp và Giám đốc được phép xem kho.
  if (canViewStock) {
    return <Dashboard />;
  }

  // Kinh doanh chỉ được xem đơn/phiếu xuất, không thấy Dashboard kho.
  if (canViewOutbound) {
    return <Navigate to={BUSINESS_OUTBOUND_PATH} replace />;
  }

  return (
    <Result
      status="403"
      title="Không có quyền truy cập"
      subTitle="Tài khoản này không được cấp quyền xem trang tổng quan kho."
    />
  );
}
