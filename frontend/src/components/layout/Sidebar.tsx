import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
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
  { label: 'Nhật ký nhập – xuất', icon: 'journal', to: ROUTES.inventoryJournal, permission: 'journal:view' },
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventory, permission: 'stock:view' },
  { label: 'Nhập kho', icon: 'in', to: ROUTES.inbound, permission: 'inbound:manage' },
  { label: 'Xuất kho', icon: 'out', to: ROUTES.outbound, permission: 'outbound:view' },
  { label: 'Kiểm kê', icon: 'check', to: ROUTES.stocktake, permission: 'stocktake:manage' },
  { label: 'Danh mục', icon: 'layers', to: ROUTES.materialCatalog, permission: 'catalog:view' },
  { label: 'Báo cáo', icon: 'report', to: ROUTES.reports, permission: 'stock:view' },
  { label: 'Tổng quan', icon: 'grid', to: ROUTES.dashboard },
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
  const journalActive = pathname.startsWith(ROUTES.inventoryJournal);
  const inventoryActive = pathname.startsWith(ROUTES.inventory) && !journalActive;
  const inboundActive = pathname.startsWith(ROUTES.inbound) || [
    ROUTES.inboundDeliveryRequests,
    ROUTES.inboundQualityInspection,
    ROUTES.inboundReceiving,
    ROUTES.inboundSupplierReturns,
  ].some((path) => pathname === path);
  const outboundActive = pathname.startsWith(ROUTES.outbound);
  const reportsActive = pathname.startsWith(ROUTES.reports) || pathname.startsWith(ROUTES.aiReport);
  const stocktakeActive = pathname.startsWith(ROUTES.stocktake);
  const catalogActive = pathname.startsWith(ROUTES.materialCatalog);
  const settingsActive = pathname.startsWith(ROUTES.auditLog) || pathname.startsWith(ROUTES.aiSettings);
  const rawMenuItems: MenuItem[] = journalActive ? [
    { label: 'Nhật ký nhập – xuất', to: ROUTES.inventoryJournal, end: true, permission: 'journal:view' },
    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true, permission: 'stock:view' },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots, end: true, permission: 'stock:view' },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard, end: true, permission: 'stock:view' },
  ] : inventoryActive ? [
    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true, permission: 'stock:view' },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots, end: true, permission: 'stock:view' },
    { label: 'Nhật ký nhập – xuất', to: ROUTES.inventoryJournal, end: true, permission: 'journal:view' },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard, end: true, permission: 'stock:view' },
  ] : inboundActive ? [
    { label: 'Danh sách phiếu nhập', to: ROUTES.inbound, end: true, permission: 'inbound:manage' },
    { label: 'Tạo phiếu nhập', to: ROUTES.inboundCreate, permission: 'inbound:manage' },
    { label: 'Yêu cầu giao hàng', to: ROUTES.inboundDeliveryRequests, permission: 'inbound:manage' },
    { label: 'Kiểm tra chất lượng', to: ROUTES.inboundQualityInspection, permission: 'inbound:manage' },
    { label: 'Tiếp nhận và kiểm đếm', to: ROUTES.inboundReceiving, permission: 'inbound:manage' },
    { label: 'Trả NCC và giao bù', to: ROUTES.inboundSupplierReturns, permission: 'inbound:manage' },
  ] : outboundActive ? [
    { label: 'Danh sách phiếu xuất', to: ROUTES.outbound, end: true, permission: 'outbound:view' },
  ] : reportsActive ? [
    { label: 'Báo cáo nhập – xuất – tồn', to: ROUTES.reports, end: true, permission: 'stock:view' },
    { label: 'Báo cáo Mela AI beta nhập xuất tồn', to: ROUTES.aiReport, permission: 'stock:view' },
  ] : stocktakeActive ? [
    { label: 'Đợt kiểm kê', to: ROUTES.stocktake, end: true, permission: 'stocktake:manage' },
    { label: 'Đối chiếu file Asia', to: ROUTES.stocktakeAsia, permission: 'stocktake:manage' },
    { label: 'Thực hiện kiểm kê', to: ROUTES.stocktakeCount, permission: 'stocktake:manage' },
    { label: 'Xử lý chênh lệch', to: ROUTES.stocktakeDiscrepancies, permission: 'stocktake:manage' },
  ] : catalogActive ? [
    { label: 'Danh mục vật tư', to: ROUTES.materialCatalog, end: true, permission: 'catalog:view' },
    { label: 'Danh mục công trình', to: ROUTES.materialCatalogProjects, permission: 'catalog:view' },
    { label: 'Danh mục đối tác', to: ROUTES.materialCatalogSuppliers, permission: 'catalog:view' },
  ] : settingsActive ? [
    { label: 'Nhật ký hoạt động', to: ROUTES.auditLog, end: true, permission: 'history:view' },
    { label: 'Người dùng & phân quyền', to: ROUTES.userPermissions, permission: 'user:manage' },
    { label: 'Mela AI beta', to: ROUTES.aiSettings, permission: 'user:manage' },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];
  const menuItems = rawMenuItems.filter(canSee);
  const sectionTitle = journalActive
    ? 'Nhật ký nhập – xuất'
    : inventoryActive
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
                : settingsActive
                  ? 'Thiết lập'
                  : 'Tổng quan';

  function isRailGroupActive(to: string) {
    if (to === ROUTES.inventoryJournal) return journalActive;
    if (to === ROUTES.inventory) return inventoryActive;
    if (to === ROUTES.inbound) return inboundActive;
    if (to === ROUTES.outbound) return outboundActive;
    if (to === ROUTES.materialCatalog) return catalogActive;
    if (to === ROUTES.reports) return reportsActive;
    if (to === ROUTES.stocktake) return stocktakeActive;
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
        <NavLink className="brand-mark" to={ROUTES.dashboard} aria-label="Về tổng quan">
          <span>TT</span>
        </NavLink>
        <nav>
          {visibleRailItems.map((item) => (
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
        <button className="rail-help" type="button" aria-label="Trợ giúp">?</button>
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
        <div className="warehouse-card">
          <span>KHO ĐANG LÀM VIỆC</span>
          <b>Kho công ty</b>
          <small>Mã kho: KCTY</small>
          <span className="status-badge"><i />Đang hoạt động</span>
        </div>
      </aside>
    </>
  );
}
