
import { Grid } from 'antd';
import { useReceiptPermissions } from './receiptPermissions';
import {
  NavLink,
  Outlet,
  useLocation,
} from 'react-router-dom';

import { INBOUND_PATH as BASE_PATH } from './inboundPaths';

const links = [
  {
    path: BASE_PATH,
    label: 'Danh sách phiếu nhập',
  },
  {
    path: `${BASE_PATH}/create`,
    label: 'Tạo phiếu nhập',
  },
];

export default function InboundLayout() {
  const screens = Grid.useBreakpoint();
  const { canCreate } = useReceiptPermissions();
  const { pathname } = useLocation();

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: screens.lg
          ? '210px minmax(0, 1fr)'
          : 'minmax(0, 1fr)',
        gap: 24,
        alignItems: 'start',
      }}
    >
      <nav
        aria-label="Điều hướng Nhập kho"
        style={{
          background: '#fff',
          padding: '20px 10px',
          border: '1px solid #e1eaf2',
          borderRadius: 6,
        }}
      >
        <h2
          style={{
            margin: '0 8px 12px',
            fontSize: 13,
            fontWeight: 700,
            color: '#6b7d8c',
            letterSpacing: '.5px',
          }}
        >
          NHẬP KHO
        </h2>

        {links.filter(({ path }) => path === BASE_PATH || canCreate).map(({ path, label }) => {
          const selected =
            path === BASE_PATH
              ? pathname === BASE_PATH ||
                (pathname.startsWith(`${BASE_PATH}/`) &&
                  pathname !== `${BASE_PATH}/create`)
              : pathname === path;

          return (
            <NavLink
              key={path}
              end
              to={path}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 9px',
                boxSizing: 'border-box',
                marginBottom: 4,
                borderRadius: 6,
                borderLeft: selected
                  ? '3px solid #00bce8'
                  : '3px solid transparent',
                background: selected
                  ? '#e3f8ff'
                  : 'transparent',
                color: selected ? '#0055a4' : '#627b91',
                fontWeight: selected ? 700 : 400,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              <span>{label}</span>
              {selected && (
                <span aria-hidden="true">›</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div style={{ minWidth: 0 }}>
        <Outlet />
      </div>
    </div>
  );
}
