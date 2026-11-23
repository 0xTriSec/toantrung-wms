import { ConfigProvider } from 'antd';
import { Outlet } from 'react-router-dom';
import { ROUTES } from '../../routes/paths';
import './catalog.css';

export const CATALOG_BASE = ROUTES.materialCatalog;

export default function CatalogLayout() {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#0054a6',
          colorBorder: '#d5e3ee',
          borderRadius: 5,
          fontSize: 13,
          controlHeight: 38,
        },
        components: {
          Table: { headerBg: '#f7f9fb', headerColor: '#7c91a5' },
          Form: { labelColor: '#405f7c', labelFontSize: 12 },
        },
      }}
    >
      <div className="mc mc-recipient">
        <Outlet />
      </div>
    </ConfigProvider>
  );
}
