import { NavLink, useLocation } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

const railItems: Array<{ label: string; icon: IconName; to?: string }> = [
  { label: 'Tổng quan', icon: 'grid', to: ROUTES.dashboard },
  { label: 'Tồn kho', icon: 'box', to: ROUTES.inventory },
  { label: 'Nhập kho', icon: 'in' },
  { label: 'Xuất kho', icon: 'out' },
  { label: 'Công trình', icon: 'building' },
  { label: 'Kiểm kê', icon: 'check' },
  { label: 'Báo cáo', icon: 'report' },
  { label: 'Danh mục', icon: 'layers' },
  { label: 'Thiết lập', icon: 'settings' },
];

export default function Sidebar() {
  const { pathname } = useLocation();
  const inventoryActive = pathname.startsWith('/inventory');
  const menuItems = inventoryActive ? [
    { label: 'Tồn theo mã vật tư', to: ROUTES.inventory, end: true },
    { label: 'Tồn theo mã lô', to: ROUTES.inventoryLots },
    { label: 'Tồn thành phẩm', to: ROUTES.inventoryFinished },
    { label: 'Tồn kho thu hồi', to: ROUTES.inventoryRecovered },
    { label: 'Nhật ký nhập – xuất', to: ROUTES.inventoryJournal },
    { label: 'Thẻ kho', to: ROUTES.inventoryStockCard },
  ] : [
    { label: 'Tổng quan kho', to: ROUTES.dashboard },
  ];

  return (
    <>
      <aside className="rail" aria-label="Nhóm chức năng">
        <NavLink className="brand-mark" to={ROUTES.dashboard} aria-label="Về tổng quan">
          <span>TT</span>
        </NavLink>
        <nav>
          {railItems.map((item) => (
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
        <div className="side-group-title">{inventoryActive ? 'Tồn kho' : 'Tổng quan'}</div>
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
