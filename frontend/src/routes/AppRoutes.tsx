import CatalogLayout from '../features/material-catalog/CatalogLayout';
import MaterialCatalogPage from '../features/material-catalog/MaterialCatalogPage';
import MaterialFormPage from '../features/material-catalog/MaterialFormPage';
import CatalogMaterialDetailPage from '../features/material-catalog/MaterialDetailPage';
import CatalogEntityPage from '../features/material-catalog/CatalogEntityPage';
import { lazy, Suspense, type ReactNode } from 'react';
import { Result } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';

// Authentication - giữ nguyên từ develop
import ChangePasswordPage from '../features/auth/ChangePasswordPage';
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage';
import LoginPage from '../features/auth/LoginPage';
import { useAuth } from '../features/auth/AuthContext';
import { RequireAuth, RequireAnyPermissions, RequirePermission, DASHBOARD_PERMISSIONS } from '../features/auth/guards';

// Dashboard - giữ nguyên từ develop
import DashboardPage from '../features/dashboard/DashboardPage';

// Inventory - giữ nguyên từ develop
import InventoryPage from '../features/inventory/InventoryPage';
import InventoryJournalPage from '../features/inventory/InventoryJournalPage';
import MaterialDetailPage from '../features/inventory/MaterialDetailPage';
import StockCardPage from '../features/inventory/StockCardPage';

// Audit Log - giữ nguyên từ develop
import AuditLog from '../features/audit-log/AuditLog';
import AiSettingsPage from '../features/ai-assistant/AiSettingsPage';
import AiReportPage from '../features/ai-assistant/AiReportPage';

// Stocktake - module cần bổ sung
import Stocktake from '../features/stocktake/Stocktake';
import SupplierPortalPage from '../features/supplier-portal/SupplierPortalPage';

// Layout và đường dẫn chung
import MainLayout from '../layouts/MainLayout';
import { ROUTES } from './paths';
import InboundVoucherListPage from '../features/inbound-voucher/InboundVoucherListPage';
import PurchaseOrderFormPage from '../features/inbound-voucher/PurchaseOrderFormPage';
import GoodsReceivingCheckPage from '../features/inbound-voucher/GoodsReceivingCheckPage';
import InboundVoucherDetailPage from '../features/inbound-voucher/InboundVoucherDetailPage';
import InboundLayout from '../features/inbound-voucher/InboundLayout';

const OutboundManagement = lazy(() => import('../features/outbound-voucher/OutboundManagement'));
const ProjectManagement = lazy(() => import('../features/project-site/ProjectManagement'));
const RecipientManagement = lazy(() => import('../features/material-catalog/RecipientManagement'));
const StockReport = lazy(() => import('../features/stock-report/StockReportPage'));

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
      currentUserId={user?.id ?? ""}
      currentUserName={user?.fullName || user?.username || 'Người dùng'}
    />
  );
}

/**
 * Thứ tự ưu tiên trang đích sau đăng nhập (BUG-R1-01, theo BA):
 * mustChangePassword cao nhất → journal:view → Nhật ký;
 * stock:view → Tồn kho; stocktake:manage → Kiểm kê;
 * catalog:view → Danh mục; report:export → Báo cáo;
 * outbound:view → Xuất kho; cuối cùng Dashboard.
 * SALES chỉ có outbound:view nên về Xuất kho (fail-closed ở API,
 * trang đích hiện thông báo khi API trả 403).
 */
export function resolveHomeRoute(permissions: string[], mustChangePassword: boolean): string {
  if (mustChangePassword) return ROUTES.changePassword;
  // GĐ2 vá rò rỉ NCC: NCC chỉ có supplier-order:view-own -> về cổng NCC, không vào /dashboard.
  if (permissions.includes('supplier-order:view-own') && !DASHBOARD_PERMISSIONS.some((c) => permissions.includes(c))) {
    return ROUTES.supplierOrders;
  }
  if (permissions.includes('journal:view')) return ROUTES.inventoryJournalIn;
  if (permissions.includes('stock:view')) return ROUTES.inventory;
  if (permissions.includes('stocktake:manage')) return ROUTES.stocktake;
  if (permissions.includes('catalog:view')) return ROUTES.materialCatalog;
  if (permissions.includes('report:export')) return ROUTES.reports;
  if (permissions.includes('outbound:view')) return ROUTES.outbound;
  return ROUTES.dashboard;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>;
  return <Navigate to={resolveHomeRoute(user?.permissions ?? [], !!user?.mustChangePassword)} replace />;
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
      <Route path={ROUTES.home} element={<HomeRedirect />} />
      <Route element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route element={<InboundLayout />}>
          <Route path={ROUTES.inbound} element={<RequirePermission code="journal:view"><InboundVoucherListPage /></RequirePermission>} />
          <Route path={ROUTES.inboundCreate} element={<RequirePermission code="inbound:manage"><PurchaseOrderFormPage /></RequirePermission>} />
          <Route path={`${ROUTES.inbound}/:id/receiving`} element={<RequirePermission code="inbound:manage"><GoodsReceivingCheckPage /></RequirePermission>} />
          <Route path={`${ROUTES.inbound}/:id`} element={<RequirePermission code="journal:view"><InboundVoucherDetailPage /></RequirePermission>} />
          <Route path={`${ROUTES.inbound}/:id/edit`} element={<RequirePermission code="inbound:manage"><PurchaseOrderFormPage /></RequirePermission>} />
        </Route>
        <Route path={ROUTES.dashboard} element={<RequireAnyPermissions codes={DASHBOARD_PERMISSIONS}><DashboardPage /></RequireAnyPermissions>} />
        <Route path={ROUTES.outbound} element={<RequirePermission code="outbound:view"><LazyModule><OutboundRoute /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.reports} element={<RequirePermission code="stock:view"><LazyModule><StockReport /></LazyModule></RequirePermission>} />
        <Route path={ROUTES.inventory} element={<RequirePermission code="stock:view"><InventoryPage view="materials" /></RequirePermission>} />
        <Route path={ROUTES.inventoryTools} element={<RequirePermission code="stock:view"><InventoryPage view="tools" /></RequirePermission>} />
        <Route path={ROUTES.inventoryLots} element={<RequirePermission code="stock:view"><InventoryPage view="lots" /></RequirePermission>} />
        <Route path={ROUTES.inventoryFinished} element={<Navigate to={`${ROUTES.inventory}?warehouse=KHOTP`} replace />} />
        <Route path={ROUTES.inventoryRecovered} element={<RequirePermission code="stock:view"><InventoryPage view="recovered" /></RequirePermission>} />
        <Route path={ROUTES.inventoryJournal} element={<Navigate to={ROUTES.inventoryJournalIn} replace />} />
        <Route path={ROUTES.inventoryJournalIn} element={<RequirePermission code="journal:view"><InventoryJournalPage lockedDirection="in" /></RequirePermission>} />
        <Route path={ROUTES.inventoryJournalOut} element={<RequirePermission code="journal:view"><InventoryJournalPage lockedDirection="out" /></RequirePermission>} />
        <Route path={ROUTES.inventoryStockCard} element={<RequirePermission code="stock:view"><StockCardPage /></RequirePermission>} />
        <Route path={ROUTES.inventoryMaterialDetail} element={<RequirePermission code="stock:view"><MaterialDetailPage /></RequirePermission>} />
        <Route path={ROUTES.supplierOrders} element={<RequirePermission code="supplier-order:view-own"><SupplierPortalPage /></RequirePermission>} />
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
          <Route path="recipients" element={<LazyModule><RecipientManagement /></LazyModule>} />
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
