import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Modal, Select, Space, Switch, Table, Tag, message } from 'antd';
import { getMaterials, saveMaterial, getMaterialLots, type Material } from './materialStorage';
export default function MaterialCatalogPage() {
 const [items,setItems]=useState<Material[]>([]);
 const [error,setError]=useState(''); const [search,setSearch]=useState(''); const [active,setActive]=useState<boolean>();
 const [editing,setEditing]=useState<Material|null>(); const [detail,setDetail]=useState<Material>();
 const [saving,setSaving]=useState(false); const [form]=Form.useForm<Material>(); const [msg,context]=message.useMessage();
 function load(){try{setItems(getMaterials());setError('');}catch(e){setError(String(e));}}
 useEffect(()=>{load();},[]);
 function edit(item:Material|null){form.resetFields();form.setFieldsValue(item ?? {isActive:true,category:'Vật tư'});setEditing(item);}
 async function save(){try{const values=await form.validateFields();setSaving(true);saveMaterial(values,editing?.code);load();setEditing(undefined);msg.success('Đã lưu vật tư');}catch(e){if(e instanceof Error)msg.error(e.message);}finally{setSaving(false);}}
 return <section>{context}<h1>Danh mục vật tư</h1><Card>
 {error && <Alert type="error" message={error} action={<Button onClick={load}>Thử lại</Button>} />}
 <Space wrap style={{marginBottom:16}}><Input.Search placeholder="Tìm mã hoặc tên vật tư" value={search} onChange={e=>setSearch(e.target.value)} />
 <Select allowClear placeholder="Trạng thái" style={{width:180}} onChange={setActive} options={[{value:true,label:'Đang sử dụng'},{value:false,label:'Ngừng sử dụng'}]} />
 <Button type="primary" onClick={()=>edit(null)}>Thêm vật tư</Button><Button onClick={load}>Làm mới</Button></Space>
 <Table rowKey="code" scroll={{x:850}} pagination={{pageSize:8}} dataSource={items.filter(i=>(active===undefined||i.isActive===active)&&`${i.code} ${i.name}`.toLowerCase().includes(search.trim().toLowerCase()))} columns={[
 {title:'MÃ VT',dataIndex:'code'},{title:'TÊN VẬT TƯ',dataIndex:'name'},{title:'ĐVT',dataIndex:'unit'},{title:'NHÓM',dataIndex:'category'},
 {title:'TRẠNG THÁI',render:(_,i)=><Tag color={i.isActive?'green':'default'}>{i.isActive?'Đang sử dụng':'Ngừng sử dụng'}</Tag>},
 {title:'THAO TÁC',render:(_,i)=><Space><Button type="link" onClick={()=>setDetail(i)}>Xem / lịch sử lô</Button><Button type="link" onClick={()=>edit(i)}>Sửa</Button></Space>}]} />
 </Card><Modal title={editing?'Sửa vật tư':'Thêm vật tư'} open={editing!==undefined} onCancel={()=>setEditing(undefined)} onOk={save} confirmLoading={saving}>
 <Form form={form} layout="vertical"><Form.Item name="code" label="Mã vật tư" rules={[{required:true,whitespace:true}]}><Input disabled={!!editing}/></Form.Item>
 <Form.Item name="name" label="Tên vật tư" rules={[{required:true,whitespace:true}]}><Input/></Form.Item>
 <Form.Item name="unit" label="Đơn vị tính" rules={[{required:true,whitespace:true}]}><Input/></Form.Item>
 <Form.Item name="category" label="Nhóm vật tư"><Input/></Form.Item><Form.Item name="note" label="Ghi chú"><Input.TextArea/></Form.Item>
 <Form.Item name="isActive" label="Đang sử dụng" valuePropName="checked"><Switch/></Form.Item></Form></Modal>
 <Modal title={detail ? `${detail.code} — ${detail.name}` : ''} open={!!detail} onCancel={()=>setDetail(undefined)} footer={null} width={850}>
 <p>{detail?.note}</p><Table rowKey="id" scroll={{x:650}} dataSource={detail?getMaterialLots(detail.code):[]} columns={[
 {title:'Phiếu',dataIndex:'documentNumber'},{title:'Ngày',dataIndex:'date'},{title:'Mã lô',dataIndex:'lotCode'},{title:'Kho',dataIndex:'warehouse'},{title:'Số lượng',dataIndex:'quantity'},{title:'Trạng thái',dataIndex:'status'}]}/></Modal></section>;
}
