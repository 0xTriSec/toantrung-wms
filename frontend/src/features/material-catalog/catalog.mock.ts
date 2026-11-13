import type { CatalogEntity, Material } from './catalog.types';
export const defaultSuppliers: CatalogEntity[] = [
  {code:'M00325', name:'Công ty Thiết bị Hiển thị', partnerType:'SUPPLIER', isActive:true, phone:'028 3822 0000', email:'demo@example.com', address:'TP. Hồ Chí Minh'},
  {code:'B00916', name:'Tiệm Vàng Kim Ngọc Ý', partnerType:'SUPPLIER', isActive:true, address:'TP. Hồ Chí Minh'},
  {code:'B00902', name:'SMILE VIỆT', partnerType:'SUPPLIER', isActive:true},
  {code:'KH-NHAN-01', name:'Khách hàng mẫu', partnerType:'CUSTOMER', isActive:true},
  {code:'TO-DIEN-01', name:'Tổ điện', partnerType:'TEAM', isActive:true},
];
export const defaultWarehouses: CatalogEntity[] = [
  {code:'KCTY',name:'Kho công ty',isActive:true},
  {code:'KHOTP',name:'Kho thành phẩm',isActive:true},
  {code:'THUHOI',name:'Kho thu hồi',isActive:true},
];
export const defaultUnits: CatalogEntity[] = ['Bộ','Cái','Tấm','Gói','Mét'].map(name=>({code:name,name,isActive:true}));
export const defaultMaterials: Material[] = [
  {code:'N_A35',name:'Bộ xử lý Colorlight A35',unit:'Bộ',materialType:'MATERIAL',category:'Bộ xử lý',isActive:true,warehouseCode:'KCTY',supplierCode:'M00325',note:'Bộ xử lý',lots:[
    {id:'demo-a35-1',lotCode:'MFZFW8091',warehouse:'KCTY',supplierCode:'M00325',date:'2026-10-15',quantity:32,documentNumber:'PNK2610216',status:'recorded'},
    {id:'demo-a35-2',lotCode:'MFZFW8030',warehouse:'KCTY',supplierCode:'M00325',date:'2026-09-20',quantity:16,documentNumber:'PNK2609190',status:'recorded'}]},
  {code:'N_G616_4',name:'Card G616 đợt 4',unit:'Cái',materialType:'MATERIAL',category:'Card điều khiển',isActive:true,warehouseCode:'KCTY',supplierCode:'B00916',spctCode:'22512/2025/HĐCCTB',contractCode:'22512/2025/HĐCCTB',note:'Card điều khiển',lots:[{id:'demo-g616',lotCode:'MFKP1260105',warehouse:'KCTY',supplierCode:'B00916',date:'2026-10-22',quantity:20,status:'recorded'}]},
  {code:'N_Q5PO_11',name:'Module Q5 Pro out_11',unit:'Cái',materialType:'MATERIAL',category:'Module LED',isActive:true,warehouseCode:'KCTY',supplierCode:'B00916',note:'Module outdoor'},
  {code:'20712/2025/HĐCCTB',name:'Bảng LED xe du lịch',unit:'Bộ',materialType:'MATERIAL',category:'Thành phẩm',isActive:true,warehouseCode:'KHOTP',supplierCode:'B00902',contractCode:'20712/2025/HĐCCTB',note:'Thành phẩm'},
  {code:'R_Q2HI_DEMO',name:'Module Q2H indoor DEMO',unit:'Cái',materialType:'RECOVERED',category:'Module LED',isActive:false,warehouseCode:'THUHOI',condition:'Cần sửa',note:'Cần kiểm tra lại'},
];
