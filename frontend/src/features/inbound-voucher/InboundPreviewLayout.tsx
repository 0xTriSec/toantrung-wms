import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Grid } from 'antd';
const links = [
  ['goods-receipt', 'Danh sách phiếu nhập'],
  ['goods-receipt/create', 'Tạo phiếu nhập'],
  ['receiving', 'Tiếp nhận hàng'],
  ['quality-inspection', 'Kiểm tra chất lượng'],
  ['supplier-return', 'Trả NCC / giao bù'],
];
export default function InboundPreviewLayout() {
  const screens = Grid.useBreakpoint();
  const { pathname } = useLocation();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: screens.lg ? '210px minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 24, alignItems: 'start' }}>
      <nav aria-label="Điều hướng Nhập kho" style={{ background: '#fff', padding: '20px 10px', border: '1px solid #e1eaf2', borderRadius: 6 }}>
        <h2 style={{ margin: '0 8px 12px', fontSize: 13, fontWeight: 700, color: '#6b7d8c', letterSpacing: '.5px' }}>NHẬP KHO</h2>
        {links.map(([path, label]) => {
          const url = `/__preview/${path}`;
          const selected = pathname === url || (path === 'goods-receipt' && /^\/__preview\/goods-receipt\/[^/]+(?:\/edit)?$/.test(pathname) && !pathname.endsWith('/create'));
          return <NavLink key={path} end to={url} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, padding: '10px 9px', boxSizing: 'border-box', marginBottom: 4, borderRadius: 6, borderLeft: selected ? '3px solid #00bce8' : '3px solid transparent', background: selected ? '#e3f8ff' : 'transparent', color: selected ? '#0055a4' : '#627b91', fontWeight: selected ? 700 : 400, fontSize: 14, textDecoration: 'none' }}>
            <span>{label}</span>{selected && <span aria-hidden="true">›</span>}
          </NavLink>;
        })}
      </nav>
      <div style={{ minWidth: 0 }}><Outlet /></div>
    </div>
  );
}
