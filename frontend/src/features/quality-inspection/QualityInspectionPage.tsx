import { useEffect,useState } from 'react';
import { Button, Card, Select, Table, message } from 'antd';
import { getSavedReceipts,updateReceipt } from '../goods-receipt/data/receiptStorage';
import type { SavedReceipt,ReceiptQualityResult } from '../goods-receipt/types/receiptForm.types';
import { QUALITY_OPTIONS } from './qualityInspection';
export default function QualityInspectionPage(){
 const [rows,setRows]=useState<SavedReceipt[]>([]);const [msg,context]=message.useMessage();
 const load=()=>setRows(getSavedReceipts().filter(r=>r.status==='draft'));useEffect(load,[]);
 function save(id:string,index:number,result:ReceiptQualityResult){try{const receipt=getSavedReceipts().find(r=>r.id===id);
 if(!receipt||receipt.status!=='draft')throw new Error('Phiếu đã thay đổi. Hãy tải lại.');
 if(!updateReceipt({...receipt,materials:receipt.materials.map((m,i)=>i===index?{...m,qualityResult:result}:m)}))throw new Error('Không lưu được kết quả');load();msg.success('Đã lưu chất lượng');}catch(e){msg.error(String(e));}}
 return <>{context}<h1>Kiểm tra chất lượng</h1><Button onClick={load}>Làm mới</Button><Card style={{marginTop:16}}><Table rowKey="key" dataSource={rows.flatMap(r=>r.materials.map((m,index)=>({...m,key:`${r.id}-${index}`,receipt:r,index})))} columns={[
 {title:'Phiếu',render:(_,row)=>row.receipt.documentNumber},{title:'Mã vật tư',dataIndex:'materialCode'},{title:'Tên vật tư',dataIndex:'materialName'},
 {title:'Kết quả',render:(_,row)=><Select style={{width:160}} value={row.qualityResult??'pending'} options={QUALITY_OPTIONS} onChange={value=>save(row.receipt.id,row.index,value)}/>}
 ]}/></Card></>;
}
