import { useEffect, useState } from 'react';
import { Button, Card, InputNumber, Space, Table, message } from 'antd';
import { Link } from 'react-router-dom';
import { getSavedReceipts, updateReceipt } from './data/receiptStorage';
import type { SavedReceipt } from './types/receiptForm.types';
export default function GoodsReceivingPage(){
 const [rows,setRows]=useState<SavedReceipt[]>([]); const [msg,context]=message.useMessage();
 const load=()=>setRows(getSavedReceipts().filter(r=>r.status==='draft'));
 useEffect(load,[]);
 function count(id:string,index:number,value:number|null){try{
 const current=getSavedReceipts().find(r=>r.id===id);
 if(!current||current.status!=='draft')throw new Error('Phiếu đã thay đổi. Tải lại danh sách.');
 if(current.materials[index].qualityResult!=='passed')throw new Error('Kiểm tra chất lượng đạt trước khi kiểm đếm.');
 if(value===null||!Number.isFinite(value)||value<0)throw new Error('Nhập số lượng không âm.');
 const next={...current,materials:current.materials.map((m,i)=>i===index?{...m,countedQuantity:value}:m)};
 if(!updateReceipt(next))throw new Error('Không lưu được phiếu.'); load();msg.success('Đã lưu kiểm đếm');
 }catch(e){msg.error(String(e));}}
 return <>{context}<h1>Tiếp nhận hàng</h1><p>Phiếu nháp chưa sinh mã lô WMS. Kiểm tra chất lượng trước, sau đó ghi nhận số lượng thực nhận.</p><Space><Link to="/__preview/goods-receipt/create">Tạo tiếp nhận</Link><Button onClick={load}>Làm mới</Button></Space><Card style={{marginTop:16}}><Table rowKey="key" scroll={{x:800}} dataSource={rows.flatMap(r=>r.materials.map((m,index)=>({...m,key:`${r.id}-${index}`,receipt:r,index})))} columns={[
 {title:'Phiếu',render:(_,row)=>row.receipt.documentNumber},{title:'Vật tư',dataIndex:'materialCode'},{title:'Theo chứng từ',dataIndex:'quantity'},
 {title:'Chất lượng',dataIndex:'qualityResult'}, {title:'Thực nhận',render:(_,row)=><InputNumber min={0} disabled={row.qualityResult!=='passed'} defaultValue={row.countedQuantity} key={`${row.key}-${row.countedQuantity}`} onBlur={e=>{const value=e.target.value.trim();if(value!==''&&Number(value)!==row.countedQuantity)count(row.receipt.id,row.index,Number(value));}}/>},
 {title:'Thao tác',render:(_,row)=><Link to={`/__preview/goods-receipt/${row.receipt.id}/edit`}>Mở phiếu</Link>}
 ]}/></Card></>;
}
