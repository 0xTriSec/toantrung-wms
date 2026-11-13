import { useMemo, useState } from 'react';
import { Alert, Button, Drawer, Input, Select, Space, Table, Tag, Tooltip } from 'antd';
import type { TableColumnsType } from 'antd';
import { FilterOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import type { Material, MaterialType } from './catalog.types';
import { usePermission } from '../auth/AuthContext';
import { useCatalogData } from './useCatalogData';
import { CATALOG_BASE } from './CatalogLayout';
export default function MaterialCatalogPage(){
 const data=useCatalogData();const navigate=useNavigate();const canManage=usePermission('catalog:manage');
 const [search,setSearch]=useState('');const [active,setActive]=useState<boolean>();const [materialType,setMaterialType]=useState<MaterialType>();const [category,setCategory]=useState<string>();
 const [warehouse,setWarehouse]=useState<string>();const [supplier,setSupplier]=useState<string>();const [filterOpen,setFilterOpen]=useState(false);
 const groups=useMemo(()=>[...new Set(data.materials.map(item=>item.category))].map(value=>({value,label:value})),[data.materials]);
 const rows=data.materials.filter(item=>(active===undefined||item.isActive===active)&&(!materialType||item.materialType===materialType)&&(!category||item.category===category)&&(!warehouse||item.warehouseCode===warehouse)&&(!supplier||item.supplierCode===supplier)&&`${item.code} ${item.name}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
 const columns:TableColumnsType<Material>=[
  {title:'MÃ VT',dataIndex:'code',width:175,render:(code:string)=><Link className="mc-code" to={`${CATALOG_BASE}/materials/${encodeURIComponent(code)}`}>{code}</Link>},
  {title:'TÊN VẬT TƯ',dataIndex:'name',width:235},
  {title:'ĐVT',dataIndex:'unit',width:70},
  {title:'LOẠI VẬT TƯ',dataIndex:'materialType',width:155,render:(value:MaterialType)=>({MATERIAL:'Vật tư',CCDC:'Công cụ dụng cụ',RECOVERED:'Vật tư thu hồi'}[value])},
  {title:'MÃ LÔ GẦN NHẤT',width:155,render:(_,item)=>data.lots.find(lot=>lot.materialCode===item.code)?.lotCode||<span className="mc-muted">—</span>},
  {title:'KHO',dataIndex:'warehouseCode',width:90,render:(value:string)=>value||'—'},
  {title:'NHÓM VẬT TƯ',dataIndex:'category',width:140},
  {title:'MÃ KH / NHÀ CUNG CẤP',width:235,render:(_,item)=>item.supplierCode?`${item.supplierCode} · ${data.suppliers.find(s=>s.code===item.supplierCode)?.name??''}`:'—'},
  {title:'GHI CHÚ',dataIndex:'note',width:160,ellipsis:true,render:(value:string)=><Tooltip title={value}>{value||'—'}</Tooltip>},
  {title:'TRẠNG THÁI',width:135,render:(_,item)=><Tag bordered={false} color={item.isActive?'success':'default'}>{item.isActive?'Đang sử dụng':'Ngừng sử dụng'}</Tag>},
  {title:'THAO TÁC',width:115,fixed:'right',render:(_,item)=><Space size={0}><Button size="small" type="link" onClick={()=>navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}`)}>Xem</Button>{canManage&&<Button size="small" type="link" onClick={()=>navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}/edit`)}>Sửa</Button>}</Space>},
 ];
 return <section><div className="mc-head"><div><h1>Danh mục vật tư</h1><p className="mc-subtitle">Quản lý mã vật tư, đơn vị tính và thông tin lô hàng trên một danh mục thống nhất.</p></div>{canManage&&<Button className="mc-primary" type="primary" icon={<PlusOutlined/>} onClick={()=>navigate(`${CATALOG_BASE}/new`)}>Thêm vật tư</Button>}</div>
 {data.error&&<Alert showIcon type="error" message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>} style={{marginBottom:16}}/>}
 <div className="mc-card"><div className="mc-filters"><Input className="mc-search" allowClear prefix={<SearchOutlined style={{color:'#8098ac'}}/>} placeholder="Tìm mã hoặc tên vật tư…" aria-label="Tìm vật tư" value={search} onChange={e=>setSearch(e.target.value)}/>
 <Select allowClear aria-label="Trạng thái vật tư" placeholder="Trạng thái" value={active} onChange={setActive} options={[{value:true,label:'Đang sử dụng'},{value:false,label:'Ngừng sử dụng'}]}/>
 <Select allowClear aria-label="Loại vật tư" placeholder="Loại vật tư" value={materialType} onChange={setMaterialType} options={[{value:'MATERIAL',label:'Vật tư'},{value:'CCDC',label:'Công cụ dụng cụ'},{value:'RECOVERED',label:'Vật tư thu hồi'}]}/>
 <Select allowClear aria-label="Nhóm vật tư" placeholder="Nhóm vật tư" value={category} onChange={setCategory} options={groups}/>
 <Button icon={<FilterOutlined/>} onClick={()=>setFilterOpen(true)}>Bộ lọc{warehouse||supplier?' •':''}</Button><Tooltip title="Tải lại danh mục"><Button aria-label="Tải lại danh mục" icon={<ReloadOutlined/>} onClick={data.reload}/></Tooltip></div>
 <Table<Material> rowKey="code" columns={columns} loading={data.loading} dataSource={rows} size="middle" scroll={{x:1705}} locale={{emptyText:'Không tìm thấy vật tư. Hãy đổi bộ lọc hoặc thêm vật tư mới.'}} pagination={{pageSize:8,showSizeChanger:false,showTotal:(total,range)=>`Hiển thị ${range[0]}–${range[1]} trong ${total} vật tư`}}/>
 <Alert className="mc-rule" showIcon type="info" message="Quy tắc dữ liệu" description="Mã vật tư và mã lô là hai trường độc lập. Danh mục chỉ lưu thông tin vận hành, không cập nhật số tồn hoặc dữ liệu tài chính."/>
 </div><Drawer title="Bộ lọc vật tư" open={filterOpen} onClose={()=>setFilterOpen(false)} width="min(340px, 100vw)">
 <p>Kho</p><Select allowClear style={{width:'100%'}} placeholder="Tất cả kho" value={warehouse} onChange={setWarehouse} options={data.warehouses.map(item=>({value:item.code,label:`${item.code} — ${item.name}`}))}/>
 <p style={{marginTop:24}}>Nhà cung cấp</p><Select allowClear showSearch optionFilterProp="label" style={{width:'100%'}} placeholder="Tất cả nhà cung cấp" value={supplier} onChange={setSupplier} options={data.suppliers.map(item=>({value:item.code,label:`${item.code} — ${item.name}`}))}/>
 <Space style={{marginTop:28}}><Button onClick={()=>{setWarehouse(undefined);setSupplier(undefined);setActive(undefined);setMaterialType(undefined);setCategory(undefined);setSearch('');}}>Xóa bộ lọc</Button><Button type="primary" onClick={()=>setFilterOpen(false)}>Xem kết quả</Button></Space></Drawer></section>;
}
