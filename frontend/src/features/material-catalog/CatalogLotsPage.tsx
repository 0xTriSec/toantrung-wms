import { useState } from 'react';
import { Alert, Button, Input, Select, Table, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { useCatalogData } from './useCatalogData';
import { CATALOG_BASE } from './CatalogLayout';
export default function CatalogLotsPage(){
 const data=useCatalogData();const [search,setSearch]=useState('');const [warehouse,setWarehouse]=useState<string>();
 const rows=data.lots.filter(lot=>(!warehouse||lot.warehouse===warehouse)&&`${lot.lotCode} ${lot.materialCode} ${lot.materialName}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
 return <section><div className="mc-head"><div><h1>Danh mục lô hàng</h1><p className="mc-subtitle">Tra cứu lô theo vật tư và kho. Giữ lịch sử của các chứng từ đã hủy để đối chiếu.</p></div><Button onClick={data.reload}>Làm mới</Button></div>
 {data.error&&<Alert showIcon type="error" message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>} style={{marginBottom:16}}/>}
 <div className="mc-card"><div className="mc-filters"><Input className="mc-search" prefix={<SearchOutlined/>} placeholder="Tìm mã lô, mã hoặc tên vật tư…" aria-label="Tìm lô hàng" allowClear value={search} onChange={e=>setSearch(e.target.value)}/>
 <Select placeholder="Tất cả kho" allowClear value={warehouse} onChange={setWarehouse} options={data.warehouses.map(item=>({value:item.code,label:`${item.code} — ${item.name}`}))}/></div>
 <Table rowKey="id" loading={data.loading} scroll={{x:1100}} dataSource={rows} pagination={{pageSize:8,showSizeChanger:false,showTotal:total=>`${total} dòng thông tin lô`}} locale={{emptyText:'Không có lô phù hợp với bộ lọc'}} columns={[
 {title:'MÃ LÔ',dataIndex:'lotCode',width:180},{title:'MÃ VẬT TƯ',dataIndex:'materialCode',width:180,render:(code:string)=><Link className="mc-code" to={`${CATALOG_BASE}/materials/${encodeURIComponent(code)}`}>{code}</Link>},
 {title:'TÊN VẬT TƯ',dataIndex:'materialName',width:230},{title:'KHO',dataIndex:'warehouse',width:90},{title:'NGÀY',dataIndex:'date',width:120},
 {title:'CHỨNG TỪ',dataIndex:'documentNumber',width:155,render:(value:string)=>value||'—'},{title:'NGUỒN',dataIndex:'source',width:110},
 {title:'TRẠNG THÁI',width:150,render:(_,lot)=><Tag color={lot.status==='cancelled'?'error':lot.status==='recorded'?'success':'blue'}>{lot.status==='cancelled'?'Phiếu đã hủy':lot.status==='recorded'?'Đã ghi nhận':'Thông tin danh mục'}</Tag>},
 ]}/><Alert className="mc-rule" showIcon message="Mã lô độc lập với mã vật tư" description="Một vật tư có thể có nhiều lô. Chọn mã vật tư để xem toàn bộ lịch sử; dữ liệu phiếu nháp không được đưa vào danh sách lô." type="info"/></div></section>;
}
