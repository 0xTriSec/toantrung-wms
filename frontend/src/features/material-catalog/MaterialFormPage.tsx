import { useEffect, useState } from 'react';
import { Alert, Button, Col, Form, Input, Modal, Result, Row, Select, Space, Switch, Table, Tooltip, message } from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { CATALOG_BASE } from './CatalogLayout';
import { useCatalogData } from './useCatalogData';
import { normalizeCode, saveMaterials } from './materialStorage';
import type { MaterialInput, MaterialType } from './catalog.types';
interface Values { warehouseCode?:string; supplierCode?:string; spctCode?:string; contractCode?:string; materials:MaterialInput[] }
const materialTypeOptions:{value:MaterialType;label:string}[]=[
 {value:'MATERIAL',label:'Vật tư'},
 {value:'CCDC',label:'Công cụ dụng cụ'},
 {value:'RECOVERED',label:'Vật tư thu hồi'},
];
export default function MaterialFormPage(){
 const {code}=useParams<{code:string}>();const editing=!!code;const navigate=useNavigate();const data=useCatalogData();
 const [form]=Form.useForm<Values>();const [saving,setSaving]=useState(false);const [msg,context]=message.useMessage();
 const lines=Form.useWatch('materials',form) as MaterialInput[]|undefined;
 const original=data.materials.find(item=>item.code===code);
 useEffect(()=>{if(editing&&original) form.setFieldsValue({...original,materials:[original]});},[editing,original,form]);
 function close(){if(form.isFieldsTouched())Modal.confirm({title:'Rời phiếu đang chỉnh sửa?',content:'Các thay đổi chưa lưu sẽ không được giữ lại.',okText:'Rời phiếu',cancelText:'Tiếp tục chỉnh sửa',onOk:()=>navigate(CATALOG_BASE)});else navigate(CATALOG_BASE);}
 async function save(){try{const values=await form.validateFields();setSaving(true);
 const saved=saveMaterials(values.materials.map(line=>({...line,warehouseCode:values.warehouseCode,supplierCode:values.supplierCode,spctCode:values.spctCode,contractCode:values.contractCode})),code);
 msg.success(editing?'Đã cập nhật vật tư':`Đã thêm ${saved.length} vật tư`);navigate(CATALOG_BASE);
 }catch(e){if(e instanceof Error)msg.error(e.message);}finally{setSaving(false);}}
 const unitOptions=data.units.filter(item=>item.isActive||item.code===original?.unit).map(item=>({value:item.code,label:item.name}));
 if(!data.loading&&editing&&!original&&!data.error)return <Result status="404" title="Không tìm thấy vật tư" extra={<Button onClick={()=>navigate(CATALOG_BASE)}>Về danh mục</Button>}/>;
 return <section>{context}<Button className="mc-back" type="text" icon={<ArrowLeftOutlined/>} onClick={close}>Danh mục vật tư</Button>
 <div className="mc-head"><div><h1>{editing?'Chỉnh sửa vật tư':'Thêm vật tư'}</h1><p className="mc-subtitle">{editing?'Cập nhật thông tin vận hành và giữ nguyên mã đã tham chiếu.':'Tạo danh mục từ một phiếu nhiều dòng. Mỗi vật tư có một mã riêng.'}</p></div></div>
 {data.error&&<Alert type="error" showIcon message={data.error} action={<Button onClick={data.reload}>Thử lại</Button>} style={{marginBottom:16}}/>}
 <Form form={form} layout="vertical" initialValues={{materials:[{code:'',name:'',unit:undefined,materialType:'MATERIAL',category:'',isActive:true,condition:'Bình thường'}]}} disabled={saving||data.loading||!!data.error}>
 <div className="mc-card" style={{marginBottom:18}}><div className="mc-section-head"><span className="mc-section-no">01</span><div><h2>Thông tin chung</h2><p>Thông tin liên kết áp dụng cho các vật tư trong phiếu</p></div></div><div className="mc-form-body"><Row gutter={[18,0]}>
 <Col xs={24} md={12} xl={6}><Form.Item name="warehouseCode" label="Kho quản lý"><Select allowClear placeholder="Chọn kho" options={data.warehouses.filter(item=>item.isActive||item.code===original?.warehouseCode).map(item=>({value:item.code,label:`${item.code} — ${item.name}`}))}/></Form.Item></Col>
 <Col xs={24} md={12} xl={6}><Form.Item name="supplierCode" label="Nhà cung cấp"><Select allowClear showSearch optionFilterProp="label" placeholder="Chọn nhà cung cấp" options={data.suppliers.filter(item=>item.partnerType==='SUPPLIER'&&(item.isActive||item.code===original?.supplierCode)).map(item=>({value:item.code,label:`${item.code} — ${item.name}`}))}/></Form.Item></Col>
 <Col xs={24} md={12} xl={6}><Form.Item name="spctCode" label="Mã SPCT"><Input maxLength={100} placeholder="Không bắt buộc"/></Form.Item></Col>
 <Col xs={24} md={12} xl={6}><Form.Item name="contractCode" label="Mã hợp đồng"><Input maxLength={100} placeholder="Không bắt buộc"/></Form.Item></Col>
 </Row></div></div>
 <div className="mc-card"><Form.List name="materials">{(fields,{add,remove})=><><div className="mc-section-head"><span className="mc-section-no">02</span><div><h2>Danh sách vật tư</h2><p>Mã, tên, loại, nhóm và đơn vị tính là bắt buộc; mã lô là thông tin riêng</p></div>{!editing&&<Button className="mc-section-action" icon={<PlusOutlined/>} onClick={()=>add({materialType:'MATERIAL',category:'',isActive:true,condition:'Bình thường'})}>Thêm dòng</Button>}</div>
 <Table rowKey="key" dataSource={fields} pagination={false} size="small" scroll={{x:1690}} columns={[
 {title:'STT',width:55,render:(_,field,index)=><span className="mc-row-number">{index+1}</span>},
 {title:'MÃ VẬT TƯ *',width:180,render:(_,field)=><Form.Item name={[field.name,'code']} style={{margin:0}} rules={[{required:true,whitespace:true,message:'Nhập mã vật tư'},{validator:(_,value:string)=>{
 if(!value?.trim())return Promise.resolve();const normalized=normalizeCode(value);
 if(data.materials.some(item=>normalizeCode(item.code)===normalized&&item.code!==code)||(form.getFieldValue('materials') as MaterialInput[]).filter(item=>item?.code&&normalizeCode(item.code)===normalized).length>1)return Promise.reject(new Error('Mã vật tư bị trùng'));
 return Promise.resolve();}}]}><Input disabled={editing} maxLength={100} placeholder="VD: N_A60_1"/></Form.Item>},
 {title:'TÊN VẬT TƯ *',width:245,render:(_,field)=><Form.Item name={[field.name,'name']} style={{margin:0}} rules={[{required:true,whitespace:true,message:'Nhập tên vật tư'}]}><Input maxLength={200} placeholder="Tên vật tư"/></Form.Item>},
 {title:'LOẠI VẬT TƯ *',width:175,render:(_,field)=><Form.Item name={[field.name,'materialType']} style={{margin:0}} rules={[{required:true,message:'Chọn loại vật tư'}]}><Select placeholder="Chọn loại" options={materialTypeOptions}/></Form.Item>},
 {title:'NHÓM VẬT TƯ *',width:175,render:(_,field)=><Form.Item name={[field.name,'category']} style={{margin:0}} rules={[{required:true,whitespace:true,message:'Nhập nhóm vật tư'}]}><Input maxLength={100} placeholder="VD: Module LED"/></Form.Item>},
 {title:'MÃ LÔ THAM CHIẾU',width:170,render:(_,field)=><Form.Item name={[field.name,'initialLotCode']} style={{margin:0}}><Input maxLength={100} placeholder="Không bắt buộc"/></Form.Item>},
 {title:'ĐƠN VỊ TÍNH *',width:130,render:(_,field)=><Form.Item name={[field.name,'unit']} style={{margin:0}} rules={[{required:true,message:'Chọn ĐVT'}]}><Select placeholder="Chọn ĐVT" options={unitOptions}/></Form.Item>},
 {title:'TÌNH TRẠNG',width:145,render:(_,field)=><Form.Item name={[field.name,'condition']} style={{margin:0}}><Select options={['Bình thường','Cần kiểm tra','Cần sửa'].map(value=>({value,label:value}))}/></Form.Item>},
 {title:'GHI CHÚ',width:190,render:(_,field)=><Form.Item name={[field.name,'note']} style={{margin:0}}><Input maxLength={500} placeholder="Ghi chú vật tư"/></Form.Item>},
 {title:'SỬ DỤNG',width:90,render:(_,field)=><Form.Item name={[field.name,'isActive']} valuePropName="checked" style={{margin:0}}><Switch size="small"/></Form.Item>},
 {title:'',width:55,fixed:'right',render:(_,field)=>!editing&&<Tooltip title="Xóa dòng"><Button danger type="text" aria-label={`Xóa dòng ${field.name+1}`} icon={<DeleteOutlined/>} disabled={fields.length===1} onClick={()=>remove(field.name)}/></Tooltip>},
 ]}/></>}</Form.List>
 <Alert className="mc-rule" showIcon type="info" message="Thông tin danh mục" description="Thêm mã lô ở đây chỉ bổ sung dữ liệu tra cứu. Việc xác nhận nhập kho và sinh mã lô WMS được thực hiện tại nghiệp vụ nhập kho."/></div>
 <div className="mc-footer"><p>{lines?.length??0} dòng vật tư · Kiểm tra mã trùng trước khi lưu</p><Space><Button onClick={close} disabled={saving}>Đóng</Button><Button className="mc-primary" type="primary" icon={<SaveOutlined/>} loading={saving} disabled={!!data.error||data.loading} onClick={save}>{editing?'Lưu thay đổi':'Lưu danh mục'}</Button></Space></div>
 </Form></section>;
}
