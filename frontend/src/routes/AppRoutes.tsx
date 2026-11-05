import InboundPreviewLayout from '../features/inbound-voucher/InboundPreviewLayout';
import GoodsReceivingPage from '../features/goods-receipt/GoodsReceivingPage';
import QualityInspectionPage from '../features/quality-inspection/QualityInspectionPage';
import SupplierReturnPage from '../features/supplier-return/SupplierReturnPage';
import { Result } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import DashboardPage from '../features/dashboard/DashboardPage';
import { RequireAuth } from '../features/auth/guards';
import MainLayout from '../layouts/MainLayout';
import InboundVoucherListPage from '../features/inbound-voucher/InboundVoucherListPage';
import InboundVoucherFormPage from '../features/inbound-voucher/InboundVoucherFormPage';
import InboundVoucherDetailPage from '../features/inbound-voucher/InboundVoucherDetailPage';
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
          <Route element={<InboundPreviewLayout />}>
            <Route path="receiving" element={<GoodsReceivingPage />} />
            <Route
              path="quality-inspection"
              element={<QualityInspectionPage />}
            />
            <Route
              path="supplier-return"
              element={<SupplierReturnPage />}
            />
            <Route
              path="goods-receipt"
              element={<InboundVoucherListPage />}
            />
            <Route
              path="goods-receipt/create"
              element={<InboundVoucherFormPage />}
            />
            <Route
              path="goods-receipt/:id"
              element={<InboundVoucherDetailPage />}
            />
            <Route
              path="goods-receipt/:id/edit"
              element={<InboundVoucherFormPage />}
            />
          </Route>
        </Route>
      )}


      <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
    </Routes>
  );
}