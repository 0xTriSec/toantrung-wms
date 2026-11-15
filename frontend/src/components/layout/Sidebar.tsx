
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

interface RailItem {
  label: string;
  icon: IconName;
  to: string;
  permission?: string;
  anyPermissions?: string[];
}

const railItems: RailItem[] = [
  // Nhóm tồn kho gồm cả nhật ký nhập – xuất, tồn theo mã vật tư, tồn theo mã lô và thẻ kho.
  // Chỉ hiện khi người dùng có ít nhất một trong hai quyền xem.
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventory, anyPermissions: ['stock:view', 'journal:view'] },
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

  let permissions: string[] = [];
  let hasProvider = false;

  // CHỈNH SỬA: Lấy thêm vai trò hiện tại.
  let userRole: string | undefined;

  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { user } = useAuth();
    permissions = user?.permissions ?? [];
    userRole = user?.role;
    hasProvider = true;
  } catch {
    hasProvider = false;
  }

  // CHỈNH SỬA: Nhận diện đúng hai vai trò.
  
const normalizedRole = (userRole ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toUpperCase()
  .replace(/[\s-]+/g, '_');

const isSupplier = normalizedRole === 'SUPPLIER';

// Nhận diện các mã vai trò Kinh doanh thường gặp.
const businessRoles = [
  'BUSINESS',
  'SALES',
  'SALE',
  'SALES_STAFF',
  'KINH_DOANH',
  'KINHDOANH',
];

const isBusiness =
  businessRoles.includes(normalizedRole) ||
  (
    hasProvider &&
    permissions.includes('outbound:view') &&
    !permissions.includes('stock:view') &&
    !permissions.includes('inbound:manage') &&
    !permissions.includes('supplier-order:view-own')
  );


  const canSee = (item: {
    permission?: string;
    anyPermissions?: string[];
  }) => {
    if (!hasProvider) return true;

    if (item.permission) {
      return permissions.includes(item.permission);
    }

    if (item.anyPermissions) {
      return item.anyPermissions.some((p) =>
        permissions.includes(p)
      );
    }

    return true;
  };

  // CHỈNH SỬA:
  // Nhà cung cấp chỉ có menu đơn nhập của mình.
  // Kinh doanh không có Dashboard.
  // Các vai trò khác giữ nguyên danh sách menu.
  const supplierRailItems: RailItem[] = [
    {
      label: 'Đơn nhập của tôi',
      icon: 'grid',
      to: ROUTES.dashboard,
      permission: 'supplier-order:view-own',
    },
  ];

  
// Chỉ hiện Dashboard cho tài khoản nội bộ có quyền,
// không phải Kinh doanh hoặc Nhà cung cấp.
const canShowDashboard =
  hasProvider &&
  !isBusiness &&
  !isSupplier &&
  permissions.includes('stock:view');

const visibleRailItems = isSupplier
  ? supplierRailItems.filter(canSee)
  : railItems.filter((item) => {
      if (item.to === ROUTES.dashboard) {
        return canShowDashboard;
      }

      // Giữ nguyên quyền hiển thị các module khác.
      return canSee(item);
    });


  // Giữ nguyên logic nhận diện các module.
  const inventoryActive = pathname.startsWith(ROUTES.inventory);

  const inboundActive =
    pathname.startsWith(ROUTES.inbound) ||
    [
      ROUTES.inboundDeliveryRequests,
      ROUTES.inboundQualityInspection,
      ROUTES.inboundReceiving,
      ROUTES.inboundSupplierReturns,
    ].some((path) => pathname === path);

  const outboundActive = pathname.startsWith(ROUTES.outbound);

  const reportsActive =
    pathname.startsWith(ROUTES.reports) ||
    pathname.startsWith(ROUTES.aiReport);

  const stocktakeActive = pathname.startsWith(ROUTES.stocktake);

  const catalogActive = pathname.startsWith(ROUTES.materialCatalog);

  const settingsActive =
    pathname.startsWith(ROUTES.auditLog) ||
    pathname.startsWith(ROUTES.aiSettings);

  // Giữ menu riêng của Nhà cung cấp.
  // Đồng thời giữ cập nhật Tồn kho từ develop.
  const rawMenuItems: MenuItem[] = isSupplier ? [
    {
      label: 'Đơn nhập của tôi',
      to: ROUTES.dashboard,
      end: true,
      permission: 'supplier-order:view-own',
    },
  ] : inventoryActive ? [
    {
      label: 'Nhật ký nhập – xuất',
      to: ROUTES.inventoryJournal,
      end: true,
      permission: 'journal:view',
    },

    { label: 'Tồn kho theo mã vật tư', to: ROUTES.inventory, end: true, permission: 'stock:view' },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots, end: true, permission: 'stock:view' },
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
  ] : isBusiness ? [
    {
      label: 'Danh sách phiếu xuất',
      to: ROUTES.outbound,
      permission: 'outbound:view',
    },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];

  const menuItems = rawMenuItems.filter(canSee);

  // CHỈNH SỬA: Tiêu đề theo vai trò.
  const sectionTitle = isSupplier
    ? 'ĐƠN NHẬP MUA'
    : isBusiness && pathname === ROUTES.dashboard
      ? 'Xuất kho'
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

  // Giữ nguyên các hàm xác định menu đang chọn.
  function isRailGroupActive(to: string) {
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
    if (
      to === ROUTES.inventory &&
      pathname.startsWith('/inventory/materials/')
    ) return true;

    if (
      to === ROUTES.inbound &&
      pathname.startsWith(`${ROUTES.inbound}/`) &&
      pathname !== ROUTES.inboundCreate
    ) return true;

    if (
      to === ROUTES.materialCatalog &&
      (
        pathname === ROUTES.materialCatalogCreate ||
        pathname.startsWith(`${ROUTES.materialCatalog}/materials/`)
      )
    ) return true;

    return routerActive;
  }

  // CHỈNH SỬA: Logo không đưa Kinh doanh về Dashboard.
  const homeRoute = isBusiness
    ? ROUTES.outbound
    : ROUTES.dashboard;

  const homeLabel = isSupplier
    ? 'Về đơn nhập của tôi'
    : isBusiness
      ? 'Về xuất kho'
      : 'Về tổng quan';

  return (
    <>
      <aside className="rail" aria-label="Nhóm chức năng">
        <NavLink
          className="brand-mark"
          to={homeRoute}
          aria-label={homeLabel}
        >
          <span>TT</span>
        </NavLink>

        <nav>
          {visibleRailItems.map((item) => (
            
        <NavLink
          key={item.label}
          to={item.to}
          end
          className={({ isActive }) =>
            isActive || isRailGroupActive(item.to)
              ? 'active'
              : ''
          }
          title={item.label}
          aria-label={item.label}
        >
          <AppIcon name={item.icon} />
        </NavLink>

          ))}
        </nav>

        <button
          className="rail-help"
          type="button"
          aria-label="Trợ giúp"
        >
          ?
        </button>
      </aside>

      <aside className="sidebar">
        <div className="wordmark">
          <img
            src="/brand/toan-trung-logo.png"
            alt="Toàn Trung"
          />
          <span>Warehouse Management System</span>
        </div>

        <div className="side-group-title">
          {sectionTitle}
        </div>

        <div className="side-menu">
          {menuItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) =>
                isSideItemActive(item.to, isActive)
                  ? 'active'
                  : ''
              }
            >
              <span>{item.label}</span>
              <AppIcon name="chevron" size={14} />
            </NavLink>
          ))}
        </div>

        {/* CHỈNH SỬA:
            Nhà cung cấp không thấy thông tin kho nội bộ.
            Các bộ phận còn lại giữ nguyên.
        */}
        {!isSupplier && (
          <div className="warehouse-card">
            <span>KHO ĐANG LÀM VIỆC</span>
            <b>Kho công ty</b>
            <small>Mã kho: KCTY</small>
            <span className="status-badge">
              <i />
              Đang hoạt động
            </span>
          </div>
        )}
      </aside>
    </>
  );
}
