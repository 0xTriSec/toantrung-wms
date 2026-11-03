import { NavLink } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import { AppIcon, type IconName } from './AppIcon';

const railItems: Array<{ label: string; icon: IconName; active?: boolean }> = [
  { label: 'Tổng quan', icon: 'grid', active: true },
  { label: 'Tồn kho', icon: 'box' },
  { label: 'Nhập kho', icon: 'in' },
  { label: 'Xuất kho', icon: 'out' },
  { label: 'Công trình', icon: 'building' },
  { label: 'Kiểm kê', icon: 'check' },
  { label: 'Báo cáo', icon: 'report' },
  { label: 'Danh mục', icon: 'layers' },
  { label: 'Thiết lập', icon: 'settings' },
];

export default function Sidebar() {
  return (
    <>
      <aside className="rail" aria-label="Nhóm chức năng">
        <NavLink className="brand-mark" to={ROUTES.dashboard} aria-label="Về tổng quan">
          <span>TT</span>
        </NavLink>
        <nav>
          {railItems.map((item) => (
            <button key={item.label} type="button" className={item.active ? 'active' : ''} title={item.label} aria-label={item.label}>
              <AppIcon name={item.icon} />
            </button>
          ))}
        </nav>
        <button className="rail-help" type="button" aria-label="Trợ giúp">?</button>
      </aside>

      <aside className="sidebar">
        <div className="wordmark">
          <img src="/brand/toan-trung-logo.png" alt="Toàn Trung" />
          <span>Warehouse Management System</span>
        </div>
        <div className="side-group-title">Tổng quan</div>
        <div className="side-menu">
          <NavLink to={ROUTES.dashboard} className="active">
            <span>Tổng quan kho</span>
            <AppIcon name="chevron" size={14} />
          </NavLink>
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
