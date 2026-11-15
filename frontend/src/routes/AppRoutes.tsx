import GoodsReceivingPage from '../features/goods-receipt/GoodsReceivingPage';
import DeliveryRequestPage from '../features/delivery-request/DeliveryRequestPage';
import SupplierReturnPage from '../features/supplier-return/SupplierReturnPage';
import QualityInspectionPage from '../features/quality-inspection/QualityInspectionPage';
import CatalogLayout from '../features/material-catalog/CatalogLayout';
import MaterialCatalogPage from '../features/material-catalog/MaterialCatalogPage';
import MaterialFormPage from '../features/material-catalog/MaterialFormPage';
import CatalogMaterialDetailPage from '../features/material-catalog/MaterialDetailPage';
import CatalogEntityPage from '../features/material-catalog/CatalogEntityPage';
import { lazy, Suspense, type ReactNode } from 'react';
import { Result } from 'antd';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';

// Authentication - giữ nguyên từ develop
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import { useAuth } from '../features/auth/AuthContext';
import { RequireAuth, RequirePermission } from '../features/auth/guards';
import { defaultRouteForUser } from '../features/auth/defaultRoute';

// Dashboard - giữ nguyên từ develop
import DashboardPage from '../features/dashboard/DashboardPage';

// Inventory - giữ nguyên từ develop
import InventoryPage from '../features/inventory/InventoryPage';
import MaterialDetailPage from '../features/inventory/MaterialDetailPage';
import StockCardPage from '../features/inventory/StockCardPage';
import TransactionJournalPage from '../features/transaction-journal/TransactionJournalPage';

// Audit Log - giữ nguyên từ develop
import AuditLog from '../features/audit-log/AuditLog';
import AiSettingsPage from '../features/ai-assistant/AiSettingsPage';
import AiReportPage from '../features/ai-assistant/AiReportPage';

// Stocktake - module cần bổ sung
import Stocktake from '../features/stocktake/Stocktake';

// Layout và đường dẫn chung
import MainLayout from '../layouts/MainLayout';
import { ROUTES } from './paths';
import InboundVoucherListPage from '../features/inbound-voucher/InboundVoucherListPage';
import InboundVoucherFormPage from '../features/inbound-voucher/InboundVoucherFormPage';
import InboundVoucherDetailPage from '../features/inbound-voucher/InboundVoucherDetailPage';
import InboundLayout from '../features/inbound-voucher/InboundLayout';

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
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const createFromJournal = params.get('create') === '1' && params.get('returnTo') === ROUTES.journal;

  return (
    <OutboundManagement
      permissions={user?.permissions ?? []}
      currentUserName={user?.fullName || user?.username || 'Người dùng'}
      initialMode={createFromJournal ? 'CREATE' : 'LIST'}
      onCreateBack={createFromJournal ? () => navigate(ROUTES.journal) : undefined}
      onVoucherSaved={createFromJournal ? (voucher) => navigate(ROUTES.journal, {
        replace: true,
        state: { successMessage: `Đã lưu phiếu xuất ${voucher.code} thành công.` },
      }) : undefined}
    />
  );
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>;
  return <Navigate to={user ? defaultRouteForUser(user) : ROUTES.dashboard} replace />;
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
      <Route path={ROUTES.home} element={<RequireAuth><HomeRedirect /></RequireAuth>} />
      <Route element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route element={<InboundLayout />}>
          <Route path={ROUTES.inbound} element={<RequirePermission code="journal:view"><InboundVoucherListPage /></RequirePermission>} />
          <Route path={ROUTES.inboundCreate} element={<RequirePermission code="inbound:manage"><InboundVoucherFormPage /></RequirePermission>} />
          <Route path={`${ROUTES.inbound}/:id`} element={<RequirePermission code="journal:view"><InboundVoucherDetailPage /></RequirePermission>} />
          <Route path={`${ROUTES.inbound}/:id/edit`} element={<RequirePermission code="inbound:manage"><InboundVoucherFormPage /></RequirePermission>} />
          <Route path={ROUTES.inboundReceiving} element={<GoodsReceivingPage />} />
          <Route path={ROUTES.inboundQualityInspection} element={<QualityInspectionPage />} />
          <Route path={ROUTES.inboundSupplierReturns} element={<SupplierReturnPage />} />
          <Route path={ROUTES.inboundDeliveryRequests} element={<DeliveryRequestPage />} />
        </Route>
        <Route path={ROUTES.dashboard} element={<DashboardPage />} />
        <Route path={ROUTES.journal} element={<RequirePermission code="journal:view"><TransactionJournalPage /></RequirePermission>} />
        <Route path={ROUTES.outbound} element={<RequirePermission code="outbound:view"><LazyModule><OutboundRoute /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.reports} element={<RequirePermission code="stock:view"><LazyModule><StockReport /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.inventory} element={<RequirePermission code="stock:view"><InventoryPage view="materials" /></RequirePermission>} />
        <Route path={ROUTES.inventoryLots} element={<RequirePermission code="stock:view"><InventoryPage view="lots" /></RequirePermission>} />
        <Route path={ROUTES.inventoryFinished} element={<Navigate to={`${ROUTES.inventory}?warehouse=KHOTP`} replace />} />
        <Route path={ROUTES.inventoryRecovered} element={<Navigate to={`${ROUTES.inventory}?warehouse=THUHOI`} replace />} />
        <Route path={ROUTES.inventoryJournal} element={<Navigate to={ROUTES.journal} replace />} />
        <Route path={ROUTES.inventoryStockCard} element={<RequirePermission code="stock:view"><StockCardPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryMaterialDetail} element={<RequirePermission code="stock:view"><MaterialDetailPage /></RequirePermission>} />
        <Route path={ROUTES.auditLog} element={<RequirePermission code="history:view"><AuditLog /></RequirePermission>} />
        <Route path={ROUTES.userPermissions} element={<RequirePermission code="user:manage"><AuditLog /></RequirePermission>} />
        <Route path={ROUTES.aiSettings} element={<RequirePermission code="user:manage"><AiSettingsPage /></RequirePermission>} />
        <Route path={ROUTES.aiReport} element={<RequirePermission code="stock:view"><AiReportPage /></RequirePermission>} />
        <Route path={`${ROUTES.stocktake}/*`} element={<RequirePermission code="stocktake:manage"><Stocktake /></RequirePermission>} />


        <Route path={ROUTES.materialCatalog} element={<RequirePermission code="catalog:view"><CatalogLayout /></RequirePermission>}>
          <Route index element={<MaterialCatalogPage />} />
          <Route path="new" element={<RequirePermission code="catalog:manage"><MaterialFormPage /></RequirePermission>} />
          <Route path="materials/:code/edit" element={<RequirePermission code="catalog:manage"><MaterialFormPage /></RequirePermission>} />
          <Route path="materials/:code" element={<CatalogMaterialDetailPage />} />
          <Route path="projects" element={<LazyModule><ProjectManagement /></LazyModule>} />
          <Route path="suppliers" element={<CatalogEntityPage key="suppliers" kind="suppliers" />} />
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
