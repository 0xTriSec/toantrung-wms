import { beforeEach, describe, expect, it } from 'vitest';
import { getMaterials, getEntities, getMaterialLots, getAllLots, saveMaterials, saveEntity } from './materialStorage';
import type { MaterialInput } from './catalog.types';
const material = (code='TEST-01'):MaterialInput=>({code,name:'Module LED kiểm thử',unit:'Cái',materialType:'MATERIAL',category:'Module LED',isActive:true,warehouseCode:'KCTY',supplierCode:'M00325'});
beforeEach(()=>localStorage.clear());
describe('Danh mục vật tư độc lập',()=>{
 it('đọc dữ liệu mẫu không ghi đè bộ nhớ; giữ tương thích dữ liệu cũ',()=>{
  expect(getMaterials().length).toBeGreaterThan(0);
  expect(localStorage.getItem('wms_material_catalog_v1')).toBeNull();
  localStorage.setItem('wms_material_catalog_v1',JSON.stringify([{code:'OLD',name:'Vật tư cũ',unit:'Cái',category:'Vật tư',isActive:true}]));
  expect(getMaterials()[0]).toMatchObject({code:'OLD',category:'Chưa phân nhóm',materialType:'MATERIAL'});
 });
 it('lưu nhiều dòng và đọc lại sau reload',()=>{
  const saved=saveMaterials([material('NEW-1'),material('NEW-2')]);
  expect(saved).toHaveLength(2);
  expect(getMaterials().filter(item=>item.code.startsWith('NEW-'))).toHaveLength(2);
 });
 it('chặn mã trùng trong phiếu, không lưu dở dang',()=>{
  const before=localStorage.getItem('wms_material_catalog_v1');
  expect(()=>saveMaterials([material(' DUP '),material('dup')])).toThrow(/trùng/);
  expect(localStorage.getItem('wms_material_catalog_v1')).toBe(before);
 });
 it('chặn trùng mã đã có, so sánh không phân biệt hoa thường và khoảng trắng đầu cuối',()=>{
  saveMaterials([material('ABC')]);
  expect(()=>saveMaterials([material(' abc ')])).toThrow(/trùng/);
 });
 it('sửa giữ mã và lịch sử lô, bổ sung lô phải gắn kho',()=>{
  saveMaterials([{...material(),initialLotCode:'LOT-CATALOG-1'}]);
  const original=getMaterials().find(item=>item.code==='TEST-01')!;
  saveMaterials([{...original,name:'Tên mới'}],'TEST-01');
  expect(getMaterialLots('TEST-01')[0]).toMatchObject({lotCode:'LOT-CATALOG-1',warehouse:'KCTY',source:'Danh mục'});
  expect(()=>saveMaterials([{...original,code:'CHANGED'}],'TEST-01')).toThrow(/không được thay đổi/);
  expect(()=>saveMaterials([{...material('NO-KHO'),warehouseCode:undefined,initialLotCode:'LOT'}])).toThrow(/Chọn kho/);
 });
 it('đổi tên NCC giữ tham chiếu bằng mã; ngừng NCC chặn liên kết mới',()=>{
  saveMaterials([material()]);
  const supplier=getEntities('suppliers').find(item=>item.code==='M00325')!;
  saveEntity('suppliers',{...supplier,name:'Tên mới',isActive:false},supplier.code);
  expect(getMaterials().find(item=>item.code==='TEST-01')?.supplierCode).toBe('M00325');
  expect(getEntities('suppliers').find(item=>item.code==='M00325')?.name).toBe('Tên mới');
  expect(()=>saveMaterials([material('NEW-SUPPLIER')])).toThrow(/không còn hoạt động/);
  const existing=getMaterials().find(item=>item.code==='TEST-01')!;
  expect(()=>saveMaterials([{...existing,note:'Giữ tham chiếu cũ'}],existing.code)).not.toThrow();
 });
 it('lô chứng từ dùng mã dòng hoặc fallback mã phiếu, bỏ nháp và giữ lịch sử hủy',()=>{
  localStorage.setItem('wms_mock_goods_receipts',JSON.stringify([
   {id:'a',documentNumber:'PN1',documentDate:'2026-11-01',warehouseCode:'KCTY',status:'recorded',lotCode:'PHIEU',materials:[{materialCode:'X',lotCode:'DONG',quantity:4}]},
   {id:'b',documentNumber:'PN2',documentDate:'2026-11-02',warehouseCode:'KCTY',status:'draft',lotCode:'DRAFT',materials:[{materialCode:'X'}]},
   {id:'c',documentNumber:'PN3',documentDate:'2026-11-03',warehouseCode:'KCTY',status:'cancelled',lotCode:'HUY',materials:[{materialCode:'X'}]},
  ]));
  expect(getMaterialLots('X').map(lot=>lot.lotCode)).toEqual(['HUY','DONG']);
  expect(getMaterialLots('X')[0].status).toBe('cancelled');
 });
 it('mã kho và ĐVT không trùng, email NCC phải hợp lệ',()=>{
  expect(()=>saveEntity('warehouses',{code:' kcty ',name:'Trùng',isActive:true})).toThrow(/đã tồn tại/);
  expect(()=>saveEntity('units',{code:'cái',name:'Trùng',isActive:true})).toThrow(/đã tồn tại/);
  expect(()=>saveEntity('suppliers',{code:'NEW',name:'NCC',isActive:true,email:'bad'})).toThrow(/Email/);
 });
 it('quản lý đủ nhà cung cấp, khách hàng và tổ nhưng chỉ cho nhà cung cấp liên kết vật tư',()=>{
  expect(getEntities('suppliers').find(item=>item.code==='M00325')?.partnerType).toBe('SUPPLIER');
  saveEntity('suppliers',{code:'CUSTOMER',name:'Khách hàng',partnerType:'CUSTOMER',isActive:true});
  saveEntity('suppliers',{code:'TEAM',name:'Tổ điện',partnerType:'TEAM',isActive:true});
  expect(()=>saveMaterials([{...material('CUSTOMER-MATERIAL'),supplierCode:'CUSTOMER'}])).toThrow(/nhà cung cấp/);
  expect(()=>saveMaterials([{...material('TEAM-MATERIAL'),supplierCode:'TEAM'}])).toThrow(/nhà cung cấp/);
  expect(()=>saveMaterials([{...material('SUPPLIER-MATERIAL'),supplierCode:'B00916'}])).not.toThrow();
 });
 it('chuyển đổi loại đối tác và loại vật tư từ dữ liệu cũ',()=>{
  localStorage.setItem('wms_catalog_suppliers_v1',JSON.stringify([
   {code:'LEGACY-RECEIVER',name:'Đối tượng nhận cũ',partnerType:'RECIPIENT',isActive:true},
   {code:'LEGACY-BOTH',name:'Đối tác hai chiều cũ',partnerType:'BOTH',isActive:true},
  ]));
  localStorage.setItem('wms_material_catalog_v1',JSON.stringify([
   {code:'R_OLD',name:'Vật tư thu hồi cũ',unit:'Cái',category:'Module',warehouseCode:'THUHOI',isActive:true},
  ]));
  expect(getEntities('suppliers')).toEqual(expect.arrayContaining([
   expect.objectContaining({code:'LEGACY-RECEIVER',partnerType:'CUSTOMER'}),
   expect.objectContaining({code:'LEGACY-BOTH',partnerType:'SUPPLIER'}),
  ]));
  expect(getMaterials()[0].materialType).toBe('RECOVERED');
 });
 it('không ghi đè dữ liệu hỏng và không tạo tồn kho khi thêm lô danh mục',()=>{
  saveMaterials([{...material(),initialLotCode:'REFERENCE'}]);
  expect(localStorage.getItem('wms_mock_goods_receipts')).toBeNull();
  expect(getAllLots().find(lot=>lot.lotCode==='REFERENCE')?.source).toBe('Danh mục');
  localStorage.setItem('wms_material_catalog_v1','BROKEN');
  expect(()=>saveMaterials([material('FAIL')])).toThrow();
  expect(localStorage.getItem('wms_material_catalog_v1')).toBe('BROKEN');
 });
});
