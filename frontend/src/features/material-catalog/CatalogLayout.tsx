import { NavLink, Outlet } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import { AppIcon } from '../../components/layout/AppIcon';
import './catalog.css';
export const CATALOG_BASE='/material-catalog';
const links=[['','Danh mục vật tư'],['suppliers','Nhà cung cấp'],['lots','Lô hàng'],['warehouses','Kho'],['units','Đơn vị tính']];
export default function CatalogLayout(){
 return <ConfigProvider theme={{token:{colorPrimary:'#0054a6',colorBorder:'#d5e3ee',borderRadius:5,fontSize:13,controlHeight:38},components:{Table:{headerBg:'#f7f9fb',headerColor:'#7c91a5'},Form:{labelColor:'#405f7c',labelFontSize:12}}}}>
  <div className="mc"><nav className="mc-nav" aria-label="Điều hướng Danh mục">
   {links.map(([path,label],index)=><NavLink key={path} end={!path} to={`${CATALOG_BASE}${path?`/${path}`:''}`}><AppIcon name={index===0?'layers':index===1?'building':index===2?'box':'grid'} size={15}/>{label}</NavLink>)}
  </nav><Outlet/></div>
 </ConfigProvider>;
}
