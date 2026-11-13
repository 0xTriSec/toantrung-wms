import { ConfigProvider } from 'antd';
import { Outlet } from 'react-router-dom';

export default function InboundLayout() {
  return (
    <ConfigProvider theme={{ token: { fontSize: 13 } }}>
      <Outlet />
    </ConfigProvider>
  );
}
