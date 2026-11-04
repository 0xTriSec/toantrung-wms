import { Result } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import DashboardPage from '../features/dashboard/DashboardPage';
import { RequireAuth } from '../features/auth/guards';
import MainLayout from '../layouts/MainLayout';
import GoodsReceiptListPage from '../features/goods-receipt/GoodsReceiptListPage';
import GoodsReceiptCreatePage from '../features/goods-receipt/GoodsReceiptCreatePage';
import GoodsReceiptDetailPage from '../features/goods-receipt/GoodsReceiptDetailPage';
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
      <Route path={ROUTES.dashboard} element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
      </Route>
      {/* Chỉ dùng để preview trong môi trường development */}
      {import.meta.env.DEV && (
        <Route path="/__preview" element={<MainLayout />}>
          <Route
            path="goods-receipt"
            element={<GoodsReceiptListPage />}
          />
          <Route
            path="goods-receipt/create"
            element={<GoodsReceiptCreatePage />}
          />
          <Route
          path="goods-receipt/:id"
          element={<GoodsReceiptDetailPage />}
        />
        <Route
          path="goods-receipt/:id/edit"
          element={<GoodsReceiptCreatePage />}
        />

        </Route>
        
      )}

      <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
    </Routes>
  );
}