import GoodsReceivingPage from '../features/goods-receipt/GoodsReceivingPage';
import DeliveryRequestPage from '../features/delivery-request/DeliveryRequestPage';
import SupplierReturnPage from '../features/supplier-return/SupplierReturnPage';
import QualityInspectionPage from '../features/quality-inspection/QualityInspectionPage';
import CatalogLayout from '../features/material-catalog/CatalogLayout';
import MaterialCatalogPage from '../features/material-catalog/MaterialCatalogPage';
import MaterialFormPage from '../features/material-catalog/MaterialFormPage';
import CatalogMaterialDetailPage from '../features/material-catalog/MaterialDetailPage';
import CatalogEntityPage from '../features/material-catalog/CatalogEntityPage';
import CatalogLotsPage from '../features/material-catalog/CatalogLotsPage';
import { lazy, Suspense, type ReactNode } from 'react';
import { Result } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';

// Authentication - giữ nguyên từ develop
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import { useAuth } from '../features/auth/AuthContext';
import { RequireAuth, RequirePermission } from '../features/auth/guards';

// Dashboard - giữ nguyên từ develop
import DashboardPage from '../features/dashboard/DashboardPage';

// Inventory - giữ nguyên từ develop
import InventoryPage from '../features/inventory/InventoryPage';
import InventoryJournalPage from '../features/inventory/InventoryJournalPage';
import MaterialDetailPage from '../features/inventory/MaterialDetailPage';
import StockCardPage from '../features/inventory/StockCardPage';

// Audit Log - giữ nguyên từ develop
import AuditLog from '../features/audit-log/AuditLog';

// Stocktake - module cần bổ sung
import Stocktake from '../features/stocktake/Stocktake';

// Layout và đường dẫn chung
import MainLayout from '../layouts/MainLayout';
import { ROUTES } from './paths';
import InboundVoucherListPage from '../features/inbound-voucher/InboundVoucherListPage';
import InboundVoucherFormPage from '../features/inbound-voucher/InboundVoucherFormPage';
import InboundVoucherDetailPage from '../features/inbound-voucher/InboundVoucherDetailPage';
import InboundLayout from '../features/inbound-voucher/InboundLayout';
import { INBOUND_PATH } from '../features/inbound-voucher/inboundPaths';

const inboundRoutes = (
  <>
    <Route index element={<InboundVoucherListPage />} />
    <Route path="create" element={<InboundVoucherFormPage />} />
    <Route path=":id" element={<InboundVoucherDetailPage />} />
    <Route path=":id/edit" element={<InboundVoucherFormPage />} />
  </>
);

const OutboundManagement = lazy(() => import('../features/outbound-voucher/OutboundManagement'));
const ProjectManagement = lazy(() => import('../features/project-site/ProjectManagement'));
const StockReport = lazy(() => import('../features/stock-report/StockReport'));

function ModuleLoading() {
  return <div className="outlet-placeholder"><span>ĐANG TẢI</span><b>Đang mở module</b><small>Vui lòng chờ trong giây lát.</small></div>;
}

function LazyModule({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ModuleLoading />}>{children}</Suspense>;
}

function OutboundRoute() {
  const { user } = useAuth();
  return (
    <OutboundManagement
      permissions={user?.permissions ?? []}
      currentUserName={user?.fullName || user?.username || 'Người dùng'}
    />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {/* AUTHENTICATION */}

      <Route
        path={ROUTES.login}
        element={<LoginPage />}
      />

      <Route
        path={ROUTES.forgotPassword}
        element={<ForgotPasswordPage />}
      />

      <Route
        path={ROUTES.changePassword}
        element={
          <RequireAuth>
            <ChangePasswordPage />
          </RequireAuth>
        }
      />

      <Route
        path={ROUTES.forbidden}
        element={
          <Result
            status="403"
            title="403"
            subTitle="Bạn không có quyền truy cập."
          />
        }
      />
      <Route path={ROUTES.home} element={<Navigate to={ROUTES.dashboard} replace />} />
      <Route element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route path={INBOUND_PATH} element={<RequirePermission code="inbound:manage"><InboundLayout /></RequirePermission>}>
          {inboundRoutes}
        </Route>
        <Route path={ROUTES.dashboard} element={<DashboardPage />} />
        <Route path="/goods-receipt/receiving" element={<RequirePermission code="inbound:manage"><GoodsReceivingPage /></RequirePermission>} />
        <Route path="/quality-inspection" element={<RequirePermission code="inbound:manage"><QualityInspectionPage /></RequirePermission>} />
        <Route path="/supplier-return" element={<RequirePermission code="inbound:manage"><SupplierReturnPage /></RequirePermission>} />
        <Route path="/delivery-request" element={<RequirePermission code="inbound:manage"><DeliveryRequestPage /></RequirePermission>} />
        <Route path={ROUTES.outbound} element={<RequirePermission code="outbound:view"><LazyModule><OutboundRoute /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.projects} element={<RequirePermission code="outbound:view"><LazyModule><ProjectManagement /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.reports} element={<RequirePermission code="stock:view"><LazyModule><StockReport /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.inventory} element={<RequirePermission code="stock:view"><InventoryPage view="materials" /></RequirePermission>} />
        <Route path={ROUTES.inventoryLots} element={<RequirePermission code="stock:view"><InventoryPage view="lots" /></RequirePermission>} />
        <Route path={ROUTES.inventoryFinished} element={<Navigate to={`${ROUTES.inventory}?warehouse=KHOTP`} replace />} />
        <Route path={ROUTES.inventoryRecovered} element={<Navigate to={`${ROUTES.inventory}?warehouse=THUHOI`} replace />} />
        <Route path={ROUTES.inventoryJournal} element={<RequirePermission code="journal:view"><InventoryJournalPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryStockCard} element={<RequirePermission code="stock:view"><StockCardPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryMaterialDetail} element={<RequirePermission code="stock:view"><MaterialDetailPage /></RequirePermission>} />
        <Route path={ROUTES.auditLog} element={<RequirePermission code="history:view"><AuditLog /></RequirePermission>} />
        <Route path={ROUTES.userPermissions} element={<RequirePermission code="user:manage"><AuditLog /></RequirePermission>} />
        <Route path={`${ROUTES.stocktake}/*`} element={<RequirePermission code="stocktake:manage"><Stocktake /></RequirePermission>} />


        <Route path="/material-catalog" element={<RequirePermission code="catalog:view"><CatalogLayout /></RequirePermission>}>
          <Route index element={<MaterialCatalogPage />} />
          <Route path="new" element={<RequirePermission code="catalog:manage"><MaterialFormPage /></RequirePermission>} />
          <Route path="materials/:code/edit" element={<RequirePermission code="catalog:manage"><MaterialFormPage /></RequirePermission>} />
          <Route path="materials/:code" element={<CatalogMaterialDetailPage />} />
          <Route path="suppliers" element={<CatalogEntityPage key="suppliers" kind="suppliers" />} />
          <Route path="warehouses" element={<CatalogEntityPage key="warehouses" kind="warehouses" />} />
          <Route path="units" element={<CatalogEntityPage key="units" kind="units" />} />
          <Route path="lots" element={<CatalogLotsPage />} />
        </Route>
      </Route>

      {/* ROUTE KHÔNG TỒN TẠI */}

      <Route
        path="*"
        element={<Navigate to={ROUTES.home} replace />}
      />
    </Routes>
  );
}