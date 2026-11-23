import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { DASHBOARD_PERMISSIONS } from '../../features/auth/guards';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

interface RailItem {
  label: string;
  icon: IconName;
  to: string;
  // Mã quyền cần có để thấy mục. Không đặt = mọi user đã đăng nhập đều thấy.
  permission?: string;
  anyPermissions?: string[];
}

const railItems: RailItem[] = [
  // Nhóm tồn kho gồm nhật ký nhập / xuất riêng, tồn theo mã vật tư / CCDC / thu hồi, tồn theo lô và thẻ kho.
  // Chỉ hiện khi người dùng có ít nhất một trong hai quyền xem.
  // Icon trỏ về Nhật ký nhập (trang mặc định của nhóm, khớp HomeRedirect + submenu đầu tiên).
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventoryJournalIn, anyPermissions: ['stock:view', 'journal:view'] },
  { label: 'Nhập kho', icon: 'in', to: ROUTES.inbound, permission: 'inbound:manage' },
  { label: 'Xuất kho', icon: 'out', to: ROUTES.outbound, permission: 'outbound:view' },
  { label: 'Kiểm kê', icon: 'check', to: ROUTES.stocktake, permission: 'stocktake:manage' },
  { label: 'Danh mục', icon: 'layers', to: ROUTES.materialCatalog, permission: 'catalog:view' },
  { label: 'Báo cáo', icon: 'report', to: ROUTES.reports, permission: 'stock:view' },
  { label: 'Đơn của NCC', icon: 'in', to: ROUTES.supplierOrders, permission: 'supplier-order:view-own' },
  // GĐ2 vá rò rỉ NCC + G2 SALES: Tổng quan chỉ hiện khi có ÍT NHẤT một quyền dữ liệu Dashboard dùng.
  // Dùng chung DASHBOARD_PERMISSIONS (không còn outbound:view) nên SALES chỉ-xem không lọt vào Tổng quan.
  { label: 'Tổng quan', icon: 'grid', to: ROUTES.dashboard, anyPermissions: DASHBOARD_PERMISSIONS },
  { label: 'Thiết lập', icon: 'settings', to: ROUTES.auditLog, anyPermissions: ['history:view', 'user:manage'] },
];

interface MenuItem {
  label: string;
  to: string;
  end?: boolean;
  permission?: string;
}

export default function Sidebar() {
  const { pathname } = useLocation();
  // Sidebar có thể được render độc lập trong test cũ (không có AuthProvider).
  // Khi đó coi như full quyền để giữ tương thích ngược; trong app thật luôn có provider.
  let permissions: string[] = [];
  let hasProvider = false;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
    hasProvider = true;
  } catch {
    hasProvider = false;
  }
  const canSee = (item: { permission?: string; anyPermissions?: string[] }) => {
    if (!hasProvider) return true;
    if (item.permission) return permissions.includes(item.permission);
    if (item.anyPermissions) return item.anyPermissions.some((p) => permissions.includes(p));
    return true;
  };
  const visibleRailItems = railItems.filter(canSee);
  // GĐ2 vá rò rỉ NCC + G2 SALES: ẩn thẻ kho nội bộ KCTY với vai trò giới hạn
  // (NCC chỉ xem đơn mình / SALES chỉ có outbound:view). Vai trò nội bộ
  // (journal/stock/catalog/report/ghi-duyệt-xác nhận...) giữ nguyên thẻ kho.
  const isRestrictedShell =
    hasProvider &&
    !permissions.some((p) =>
      ['journal:view', 'stock:view', 'stocktake:manage', 'catalog:view', 'report:export', 'outbound:create', 'outbound:approve', 'outbound:confirm', 'inbound:manage', 'history:view', 'user:manage'].includes(p),
    );
  // Icon nhóm Tồn kho ưu tiên về Nhật ký nhập (trang mặc định, khớp submenu đầu tiên).
  // Riêng user chỉ có stock:view mà không có journal:view thì trỏ về /inventory để tránh 403.
  const inventoryRailTo = permissions.includes('journal:view') ? ROUTES.inventoryJournalIn : ROUTES.inventory;
  const resolvedRailItems = visibleRailItems.map((item) =>
    item.label === 'Tồn kho' ? { ...item, to: inventoryRailTo } : item,
  );
  const inventoryActive = pathname.startsWith(ROUTES.inventory);
  const inboundActive = pathname.startsWith(ROUTES.inbound);
  const outboundActive = pathname.startsWith(ROUTES.outbound);
  const reportsActive = pathname.startsWith(ROUTES.reports) || pathname.startsWith(ROUTES.aiReport);
  const stocktakeActive = pathname.startsWith(ROUTES.stocktake);
  const catalogActive = pathname.startsWith(ROUTES.materialCatalog);
  const settingsActive = pathname.startsWith(ROUTES.auditLog) || pathname.startsWith(ROUTES.aiSettings);
  const supplierActive = pathname.startsWith(ROUTES.supplierOrders);
  const rawMenuItems: MenuItem[] = inventoryActive ? [
    { label: 'Nhật ký nhập', to: ROUTES.inventoryJournalIn, end: true, permission: 'journal:view' },
    { label: 'Nhật ký xuất', to: ROUTES.inventoryJournalOut, end: true, permission: 'journal:view' },
    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true, permission: 'stock:view' },
    { label: 'Tồn theo công cụ dụng cụ', to: ROUTES.inventoryTools, end: true, permission: 'stock:view' },
    { label: 'Tồn theo vật tư thu hồi', to: ROUTES.inventoryRecovered, end: true, permission: 'stock:view' },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots, end: true, permission: 'stock:view' },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard, end: true, permission: 'stock:view' },
  ] : inboundActive ? [
    { label: 'Danh sách phiếu nhập', to: ROUTES.inbound, end: true, permission: 'inbound:manage' },
    { label: 'Tạo phiếu nhập', to: ROUTES.inboundCreate, permission: 'inbound:manage' },
  ] : outboundActive ? [
    { label: 'Danh sách phiếu xuất', to: ROUTES.outbound, end: true, permission: 'outbound:view' },
  ] : reportsActive ? [
    { label: 'Báo cáo nhập – xuất – tồn', to: ROUTES.reports, end: true, permission: 'stock:view' },
    { label: 'Báo cáo Mela AI beta nhập xuất tồn', to: ROUTES.aiReport, permission: 'stock:view' },
  ] : stocktakeActive ? [
    { label: 'Đợt kiểm kê', to: ROUTES.stocktake, end: true, permission: 'stocktake:manage' },
    { label: 'Thực hiện kiểm kê', to: ROUTES.stocktakeCount, permission: 'stocktake:manage' },
    { label: 'Xử lý chênh lệch', to: ROUTES.stocktakeDiscrepancies, permission: 'stocktake:manage' },
    { label: 'Đối chiếu file Asia', to: ROUTES.stocktakeAsia, permission: 'stocktake:manage' },
  ] : catalogActive ? [
    { label: 'Danh mục vật tư', to: ROUTES.materialCatalog, end: true, permission: 'catalog:view' },
    { label: 'Danh mục công trình', to: ROUTES.materialCatalogProjects, permission: 'catalog:view' },
    { label: 'Danh mục đối tác', to: ROUTES.materialCatalogSuppliers, permission: 'catalog:view' },
    { label: 'Đối tượng nhận', to: ROUTES.materialCatalogRecipients, permission: 'catalog:view' },
  ] : supplierActive ? [
    { label: 'Đơn hàng của tôi', to: ROUTES.supplierOrders, end: true, permission: 'supplier-order:view-own' },
  ] : settingsActive ? [
    { label: 'Nhật ký hoạt động', to: ROUTES.auditLog, end: true, permission: 'history:view' },
    { label: 'Người dùng & phân quyền', to: ROUTES.userPermissions, permission: 'user:manage' },
    { label: 'Mela AI beta', to: ROUTES.aiSettings, permission: 'user:manage' },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];
  const menuItems = rawMenuItems.filter(canSee);
  const sectionTitle = inventoryActive
    ? 'Tồn kho'
    : inboundActive
      ? 'Nhập kho'
      : outboundActive
        ? 'Xuất kho'
        : reportsActive
            ? 'Báo cáo'
            : stocktakeActive
              ? 'Kiểm kê'
              : catalogActive
                ? 'Danh mục'
                : supplierActive
                  ? 'Nhà cung cấp'
                  : settingsActive
                    ? 'Thiết lập'
                    : 'Tổng quan';

  function isRailGroupActive(to: string) {
    if (to === ROUTES.inventory || to === ROUTES.inventoryJournal || to === ROUTES.inventoryJournalIn || to === ROUTES.inventoryJournalOut) return inventoryActive;
    if (to === ROUTES.inbound) return inboundActive;
    if (to === ROUTES.outbound) return outboundActive;
    if (to === ROUTES.materialCatalog) return catalogActive;
    if (to === ROUTES.reports) return reportsActive;
    if (to === ROUTES.stocktake) return stocktakeActive;
    if (to === ROUTES.supplierOrders) return supplierActive;
    if (to === ROUTES.auditLog) return settingsActive;
    if (to === ROUTES.dashboard) return pathname === ROUTES.dashboard;
    return false;
  }

  function isSideItemActive(to: string, routerActive: boolean) {
    if (to === ROUTES.inventory && pathname.startsWith('/inventory/materials/')) return true;
    if (to === ROUTES.inbound && pathname.startsWith(`${ROUTES.inbound}/`) && pathname !== ROUTES.inboundCreate) return true;
    if (to === ROUTES.materialCatalog && (pathname === ROUTES.materialCatalogCreate || pathname.startsWith(`${ROUTES.materialCatalog}/materials/`))) return true;
    return routerActive;
  }

  return (
    <>
      <aside className="rail" aria-label="Nhóm chức năng">
        {/* Logo TT về trang chính "/" để HomeRedirect tự chọn Nhật ký nhập – xuất
            khi có quyền journal:view, còn lại mới về Tổng quan — bấm 1 hay đúp đều chuẩn. */}
        <NavLink className="brand-mark" to={ROUTES.home} aria-label="Về trang chính">
          <span>TT</span>
        </NavLink>
        <nav>
          {resolvedRailItems.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end
              className={({ isActive }) => (isActive || isRailGroupActive(item.to) ? 'active' : '')}
              title={item.label}
              aria-label={item.label}
            >
              <AppIcon name={item.icon} />
            </NavLink>
          ))}
        </nav>
      </aside>

      <aside className="sidebar">
        <div className="wordmark">
          <img src="/brand/toan-trung-logo.png" alt="Toàn Trung" />
          <span>Warehouse Management System</span>
        </div>
        <div className="side-group-title">{sectionTitle}</div>
        <div className="side-menu">
          {menuItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) => (isSideItemActive(item.to, isActive) ? 'active' : '')}
            >
              <span>{item.label}</span>
              <AppIcon name="chevron" size={14} />
            </NavLink>
          ))}
        </div>
        {!isRestrictedShell && (
        <div className="warehouse-card warehouse-card--live">
          <span>KHO ĐANG LÀM VIỆC</span>
          <b>Kho công ty</b>
          <small>Mã kho: KCTY</small>
          <span className="warehouse-live"><i aria-hidden="true" />Dữ liệu trực tiếp</span>
        </div>
        )}
      </aside>
    </>
  );
}
