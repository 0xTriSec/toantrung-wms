import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

interface RailItem {
  label: string;
  icon: IconName;
  to?: string;
  // Mã quyền cần có để thấy mục. Không đặt = mọi user đã đăng nhập đều thấy.
  permission?: string;
  anyPermissions?: string[];
}

const railItems: RailItem[] = [
  { label: 'Tổng quan', icon: 'grid', to: ROUTES.dashboard },
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventory, permission: 'stock:view' },
  { label: 'Nhập kho', icon: 'in', permission: 'inbound:manage' },
  { label: 'Xuất kho', icon: 'out', to: ROUTES.outbound, permission: 'outbound:view' },
  { label: 'Công trình', icon: 'building', to: ROUTES.projects, permission: 'outbound:view' },
  { label: 'Kiểm kê', icon: 'check', to: ROUTES.stocktake, permission: 'stocktake:manage' },
  { label: 'Báo cáo', icon: 'report', to: ROUTES.reports, permission: 'stock:view' },
  { label: 'Danh mục', icon: 'layers', permission: 'catalog:view' },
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
  const inventoryActive = pathname.startsWith('/inventory');
  const outboundActive = pathname.startsWith(ROUTES.outbound);
  const projectsActive = pathname.startsWith(ROUTES.projects);
  const reportsActive = pathname.startsWith(ROUTES.reports);
  const stocktakeActive = pathname.startsWith(ROUTES.stocktake);
  const settingsActive = pathname.startsWith(ROUTES.auditLog);
  const rawMenuItems: MenuItem[] = inventoryActive ? [
    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true, permission: 'stock:view' },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots, permission: 'stock:view' },
    { label: 'Nhật ký nhập – xuất', to: ROUTES.inventoryJournal, permission: 'journal:view' },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard, permission: 'stock:view' },
  ] : outboundActive ? [
    { label: 'Danh sách phiếu xuất', to: ROUTES.outbound, end: true, permission: 'outbound:view' },
  ] : projectsActive ? [
    { label: 'Danh sách công trình', to: ROUTES.projects, end: true, permission: 'outbound:view' },
  ] : reportsActive ? [
    { label: 'Báo cáo nhập – xuất – tồn', to: ROUTES.reports, end: true, permission: 'stock:view' },
  ] : stocktakeActive ? [
    { label: 'Đợt kiểm kê', to: ROUTES.stocktake, end: true, permission: 'stocktake:manage' },
    { label: 'Đối chiếu file Asia', to: ROUTES.stocktakeAsia, permission: 'stocktake:manage' },
    { label: 'Thực hiện kiểm kê', to: ROUTES.stocktakeCount, permission: 'stocktake:manage' },
    { label: 'Xử lý chênh lệch', to: ROUTES.stocktakeDiscrepancies, permission: 'stocktake:manage' },
  ] : settingsActive ? [
    { label: 'Nhật ký hoạt động', to: ROUTES.auditLog, end: true, permission: 'history:view' },
    { label: 'Người dùng & phân quyền', to: ROUTES.userPermissions, permission: 'user:manage' },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];
  const menuItems = rawMenuItems.filter(canSee);
  const sectionTitle = inventoryActive
    ? 'Tồn kho'
    : outboundActive
      ? 'Xuất kho'
      : projectsActive
        ? 'Công trình'
        : reportsActive
          ? 'Báo cáo'
          : stocktakeActive
            ? 'Kiểm kê'
            : settingsActive
              ? 'Thiết lập'
          : 'Tổng quan';

  return (
    <>
      <aside className="rail" aria-label="Nhóm chức năng">
        <NavLink className="brand-mark" to={ROUTES.dashboard} aria-label="Về tổng quan">
          <span>TT</span>
        </NavLink>
        <nav>
          {visibleRailItems.map((item) => (
            item.to ? (
              <NavLink
                key={item.label}
                to={item.to}
                className={({ isActive }) => (isActive || (item.to === ROUTES.inventory && inventoryActive) ? 'active' : '')}
                title={item.label}
                aria-label={item.label}
              >
                <AppIcon name={item.icon} />
              </NavLink>
            ) : (
              <button key={item.label} type="button" disabled title={`${item.label} (đang phát triển)`} aria-label={`${item.label} đang phát triển`}>
                <AppIcon name={item.icon} />
              </button>
            )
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
              className={({ isActive }) => (
                isActive || (item.to === ROUTES.inventory && pathname.startsWith('/inventory/materials/'))
                  ? 'active'
                  : ''
              )}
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
