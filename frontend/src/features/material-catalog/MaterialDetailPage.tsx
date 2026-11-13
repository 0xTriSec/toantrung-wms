import { Alert, Button, Descriptions, Empty, Space, Table, Tag } from 'antd';
import { ArrowLeftOutlined, EditOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { usePermission } from '../auth/AuthContext';
import { useCatalogData } from './useCatalogData';
import { CATALOG_BASE } from './CatalogLayout';
const materialTypeLabel={MATERIAL:'Vật tư',CCDC:'Công cụ dụng cụ',RECOVERED:'Vật tư thu hồi'} as const;
export default function MaterialDetailPage(){
 const {code}=useParams();const data=useCatalogData();const navigate=useNavigate();const canManage=usePermission('catalog:manage');const item=data.materials.find(m=>m.code===code);
 const lots=data.lots.filter(lot=>lot.materialCode===code);
 return <section><Button className="mc-back" type="text" icon={<ArrowLeftOutlined/>} onClick={()=>navigate(CATALOG_BASE)}>Danh mục vật tư</Button>
 {data.error?<Alert type="error" showIcon message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>}/>:!item?<Empty description={data.loading?'Đang tải vật tư…':'Không tìm thấy vật tư'}/>:<>
 <div className="mc-head"><div><h1>{item.name}</h1><Space><span className="mc-code">{item.code}</span><Tag color={item.isActive?'success':'default'}>{item.isActive?'Đang sử dụng':'Ngừng sử dụng'}</Tag></Space></div>{canManage&&<Button className="mc-primary" type="primary" icon={<EditOutlined/>} onClick={()=>navigate(`${CATALOG_BASE}/materials/${encodeURIComponent(item.code)}/edit`)}>Chỉnh sửa vật tư</Button>}</div>
 <div className="mc-card" style={{marginBottom:20}}><div className="mc-section-head"><span className="mc-section-no">01</span><div><h2>Thông tin vật tư</h2><p>Thông tin vận hành và các danh mục liên kết</p></div></div><div className="mc-form-body"><Descriptions column={{xs:1,sm:2,lg:3}} size="small" layout="vertical" items={[
 {key:'code',label:'Mã vật tư',children:item.code},{key:'materialType',label:'Loại vật tư',children:materialTypeLabel[item.materialType]},{key:'category',label:'Nhóm vật tư',children:item.category},{key:'unit',label:'Đơn vị tính',children:data.units.find(u=>u.code===item.unit)?.name??item.unit},
 {key:'warehouse',label:'Kho quản lý',children:data.warehouses.find(w=>w.code===item.warehouseCode)?.name??item.warehouseCode??'—'},
 {key:'supplier',label:'Nhà cung cấp',children:data.suppliers.find(s=>s.code===item.supplierCode)?.name??item.supplierCode??'—'},
 {key:'condition',label:'Tình trạng',children:item.condition||'—'},{key:'spct',label:'Mã SPCT',children:item.spctCode||'—'},
 {key:'contract',label:'Mã hợp đồng',children:item.contractCode||'—'},{key:'note',label:'Ghi chú',children:item.note||'—'},
 ]}/></div></div>
 <div className="mc-card"><div className="mc-section-head"><span className="mc-section-no">02</span><div><h2>Lịch sử các lô</h2><p>{lots.length} dòng thông tin · Phiếu nháp không xuất hiện trong lịch sử lô</p></div></div>
 <Table rowKey="id" scroll={{x:850}} dataSource={lots} pagination={{pageSize:6,showSizeChanger:false}} locale={{emptyText:'Vật tư chưa có thông tin lô'}} columns={[
 {title:'MÃ LÔ',dataIndex:'lotCode'},{title:'NGÀY',dataIndex:'date'},{title:'KHO',dataIndex:'warehouse'},{title:'CHỨNG TỪ',dataIndex:'documentNumber',render:(value:string)=>value||'—'},
 {title:'SL THAM CHIẾU',dataIndex:'quantity',render:(value:number)=>value??'—'},{title:'NGUỒN',dataIndex:'source'},
 {title:'TRẠNG THÁI',render:(_,lot)=><Tag color={lot.status==='cancelled'?'error':lot.status==='recorded'?'success':'blue'}>{lot.status==='cancelled'?'Phiếu đã hủy':lot.status==='recorded'?'Đã ghi nhận':'Thông tin danh mục'}</Tag>}
 ]}/></div></>}
 </section>;
}
