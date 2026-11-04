import { Result } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import DashboardPage from '../features/dashboard/DashboardPage';
import InventoryPage from '../features/inventory/InventoryPage';
import InventoryJournalPage from '../features/inventory/InventoryJournalPage';
import MaterialDetailPage from '../features/inventory/MaterialDetailPage';
import StockCardPage from '../features/inventory/StockCardPage';
import { RequireAuth, RequirePermission } from '../features/auth/guards';
import MainLayout from '../layouts/MainLayout';
import { ROUTES } from './paths';

export function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
      <Route
        path={ROUTES.changePassword}
        element={<RequireAuth><ChangePasswordPage /></RequireAuth>}
      />
      <Route
        path={ROUTES.forbidden}
        element={<Result status="403" title="403" subTitle="Bạn không có quyền truy cập." />}
      />
      <Route path={ROUTES.home} element={<Navigate to={ROUTES.dashboard} replace />} />
      <Route element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route path={ROUTES.dashboard} element={<DashboardPage />} />
        <Route path={ROUTES.inventory} element={<RequirePermission code="stock:view"><InventoryPage view="materials" /></RequirePermission>} />
        <Route path={ROUTES.inventoryLots} element={<RequirePermission code="stock:view"><InventoryPage view="lots" /></RequirePermission>} />
        <Route path={ROUTES.inventoryFinished} element={<RequirePermission code="stock:view"><InventoryPage view="finished" /></RequirePermission>} />
        <Route path={ROUTES.inventoryRecovered} element={<RequirePermission code="stock:view"><InventoryPage view="recovered" /></RequirePermission>} />
        <Route path={ROUTES.inventoryJournal} element={<RequirePermission code="journal:view"><InventoryJournalPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryStockCard} element={<RequirePermission code="stock:view"><StockCardPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryMaterialDetail} element={<RequirePermission code="stock:view"><MaterialDetailPage /></RequirePermission>} />
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
    </Routes>
  );
}
