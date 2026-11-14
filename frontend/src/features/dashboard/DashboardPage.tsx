import { useAuth } from '../auth/AuthContext';
import Dashboard from './Dashboard';
import SupplierDashboard from './SupplierDashboard';

/** Một URL /dashboard; FE Nhà cung cấp có nội dung khác nhân viên công ty. */
export default function DashboardPage() {
  const { user } = useAuth();
  return user?.role === 'SUPPLIER' ? <SupplierDashboard /> : <Dashboard />;
}
