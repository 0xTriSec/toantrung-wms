import { NavLink, useLocation } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

const railItems: Array<{ label: string; icon: IconName; to: string }> = [
  { label: 'Tổng quan', icon: 'grid', to: ROUTES.dashboard },
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventory },
  { label: 'Nhập kho', icon: 'in', to: ROUTES.inbound },
  { label: 'Xuất kho', icon: 'out', to: ROUTES.outbound },
  { label: 'Công trình', icon: 'building', to: ROUTES.projects },
  { label: 'Kiểm kê', icon: 'check', to: ROUTES.stocktake },
  { label: 'Báo cáo', icon: 'report', to: ROUTES.reports },
  { label: 'Danh mục', icon: 'layers', to: ROUTES.materialCatalog },
  { label: 'Thiết lập', icon: 'settings', to: ROUTES.auditLog },
];

export default function Sidebar() {
  const { pathname } = useLocation();
  const inventoryActive = pathname.startsWith(ROUTES.inventory);
  const inboundActive = pathname.startsWith(ROUTES.inbound) || [
    ROUTES.inboundDeliveryRequests,
    ROUTES.inboundQualityInspection,
    ROUTES.inboundReceiving,
    ROUTES.inboundSupplierReturns,
  ].some((path) => pathname === path);
  const outboundActive = pathname.startsWith(ROUTES.outbound);
  const projectsActive = pathname.startsWith(ROUTES.projects);
  const reportsActive = pathname.startsWith(ROUTES.reports);
  const stocktakeActive = pathname.startsWith(ROUTES.stocktake);
  const catalogActive = pathname.startsWith(ROUTES.materialCatalog);
  const settingsActive = pathname.startsWith(ROUTES.auditLog);

  const menuItems = inventoryActive ? [
    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots },
    { label: 'Nhật ký nhập – xuất', to: ROUTES.inventoryJournal },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard },
  ] : inboundActive ? [
    { label: 'Danh sách phiếu nhập', to: ROUTES.inbound, end: true },
    { label: 'Tạo phiếu nhập', to: ROUTES.inboundCreate },
    { label: 'Yêu cầu giao hàng', to: ROUTES.inboundDeliveryRequests },
    { label: 'Kiểm tra chất lượng', to: ROUTES.inboundQualityInspection },
    { label: 'Tiếp nhận và kiểm đếm', to: ROUTES.inboundReceiving },
    { label: 'Trả NCC và giao bù', to: ROUTES.inboundSupplierReturns },
  ] : outboundActive ? [
    { label: 'Danh sách phiếu xuất', to: ROUTES.outbound, end: true },
  ] : projectsActive ? [
    { label: 'Danh sách công trình', to: ROUTES.projects, end: true },
  ] : reportsActive ? [
    { label: 'Báo cáo nhập – xuất – tồn', to: ROUTES.reports, end: true },
  ] : stocktakeActive ? [
    { label: 'Đợt kiểm kê', to: ROUTES.stocktake, end: true },
    { label: 'Đối chiếu file Asia', to: ROUTES.stocktakeAsia },
    { label: 'Thực hiện kiểm kê', to: ROUTES.stocktakeCount },
    { label: 'Xử lý chênh lệch', to: ROUTES.stocktakeDiscrepancies },
  ] : catalogActive ? [
    { label: 'Danh mục vật tư', to: ROUTES.materialCatalog, end: true },
    { label: 'Nhà cung cấp', to: ROUTES.materialCatalogSuppliers },
    { label: 'Lô hàng', to: ROUTES.materialCatalogLots },
    { label: 'Kho', to: ROUTES.materialCatalogWarehouses },
    { label: 'Đơn vị tính', to: ROUTES.materialCatalogUnits },
  ] : settingsActive ? [
    { label: 'Nhật ký hoạt động', to: ROUTES.auditLog, end: true },
    { label: 'Người dùng & phân quyền', to: ROUTES.userPermissions },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];

  const sectionTitle = inventoryActive
    ? 'Tồn kho'
    : inboundActive
      ? 'Nhập kho'
      : outboundActive
        ? 'Xuất kho'
        : projectsActive
          ? 'Công trình'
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
    if (to === ROUTES.inventory) return inventoryActive;
    if (to === ROUTES.inbound) return inboundActive;
    if (to === ROUTES.materialCatalog) return catalogActive;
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
          {railItems.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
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
