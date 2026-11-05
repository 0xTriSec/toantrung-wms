
import { Grid, Select } from 'antd';
import { useState } from 'react';
import { ReceiptDemoRoleContext, DEV_ACCOUNTING_ROLE, type AccountingRole } from './receiptPermissions';
import {
  NavLink,
  Outlet,
  useLocation,
} from 'react-router-dom';

const BASE_PATH = '/__preview/inbound-voucher';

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

export default function InboundPreviewLayout() {
  const screens = Grid.useBreakpoint();
  const [role, setRole] = useState<AccountingRole>(DEV_ACCOUNTING_ROLE);
  const { pathname } = useLocation();

  return (
    <ReceiptDemoRoleContext.Provider value={role}>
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

        <label style={{display:'block', padding:'0 8px', marginBottom:16, fontSize:12}}>
          Vai trò demo
          <Select aria-label="Vai trò demo chứng từ nhập" value={role} onChange={setRole} style={{width:'100%',marginTop:6}} options={[
            {value:'warehouse_accountant',label:'Kế toán kho'},
            {value:'general_accountant',label:'Kế toán tổng hợp'},
          ]} />
        </label>
        {links.map(({ path, label }) => {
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
    </ReceiptDemoRoleContext.Provider>
  );
}
