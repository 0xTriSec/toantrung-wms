import { useAuth } from '../../features/auth/AuthContext';
import { AppIcon } from './AppIcon';

export default function Header() {
  const { user } = useAuth();

  return (
    <header className="topbar">
      <div className="top-context"><span>TOÀN TRUNG</span><i /><b>WMS</b><em>Since 2005</em></div>
      <div className="top-actions">
        <div className="header-search">
          <AppIcon name="search" size={16} />
          <input aria-label="Tìm kiếm" placeholder="Tìm vật tư, chứng từ, mã lô..." />
          <kbd>Ctrl K</kbd>
        </div>
        <button className="notification" type="button" aria-label="Thông báo"><AppIcon name="bell"/><i /></button>
        <div className="user-summary">
          <span>KT</span>
          <div><b>{user?.fullName ?? 'Kế toán tổng hợp'}</b><small>Toàn bộ 3 kho</small></div>
          <span>⌄</span>
        </div>
      </div>
    </header>
  );
}
