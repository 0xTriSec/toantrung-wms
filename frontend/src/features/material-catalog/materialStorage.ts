import { defaultMaterials, defaultSuppliers, defaultUnits, defaultWarehouses } from './catalog.mock';
import type { CatalogEntity, EntityKind, Material, MaterialInput, MaterialLotRow, MaterialType, PartnerType } from './catalog.types';
export type { Material } from './catalog.types';
const MATERIAL_KEY = 'wms_material_catalog_v1';
const entityKeys: Record<EntityKind,string> = {suppliers:'wms_catalog_suppliers_v1',warehouses:'wms_catalog_warehouses_v1',units:'wms_catalog_units_v1'};
const entityDefaults: Record<EntityKind,CatalogEntity[]> = {suppliers:defaultSuppliers,warehouses:defaultWarehouses,units:defaultUnits};
export const normalizeCode = (code: string) => code.trim().toLocaleLowerCase('vi');
function readArray<T>(key: string, defaults: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return structuredClone(defaults);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some(item=>!item || typeof item!=='object')) throw new Error();
    return parsed as T[];
  } catch { throw new Error('Không đọc được dữ liệu danh mục. Dữ liệu cũ được giữ nguyên; hãy kiểm tra bộ nhớ trình duyệt.'); }
}
function persist<T>(key:string, value:T) {
  try { localStorage.setItem(key,JSON.stringify(value)); }
  catch { throw new Error('Không lưu được dữ liệu. Kiểm tra dung lượng và quyền lưu trữ của trình duyệt.'); }
}
export function getMaterials(): Material[] {
  const rows=readArray<Material>(MATERIAL_KEY, defaultMaterials);
  if (rows.some(item=>typeof item.code!=='string'||typeof item.name!=='string'||typeof item.unit!=='string')) throw new Error('Dữ liệu vật tư không hợp lệ.');
  return rows.map(item=>({
    ...item,
    materialType: normalizeMaterialType(item),
    category: normalizeMaterialGroup(item.category),
    isActive:item.isActive!==false,
  }));
}
function normalizeMaterialGroup(value: string | undefined): string {
  const group = value?.trim();
  if (!group || ['vật tư', 'công cụ dụng cụ', 'vật tư thu hồi'].includes(group.toLocaleLowerCase('vi'))) return 'Chưa phân nhóm';
  return group;
}
function normalizeMaterialType(item: Partial<Material>): MaterialType {
  if (item.materialType === 'MATERIAL' || item.materialType === 'CCDC' || item.materialType === 'RECOVERED') return item.materialType;
  const legacy = `${item.category ?? ''} ${item.warehouseCode ?? ''} ${item.code ?? ''}`.toLocaleLowerCase('vi');
  if (legacy.includes('thu hồi') || legacy.includes('thuhoi') || String(item.code ?? '').toUpperCase().startsWith('R_')) return 'RECOVERED';
  if (legacy.includes('công cụ') || legacy.includes('ccdc')) return 'CCDC';
  return 'MATERIAL';
}
function normalizePartnerType(value: unknown): PartnerType {
  if (value === 'CUSTOMER' || value === 'TEAM' || value === 'SUPPLIER') return value;
  if (value === 'RECIPIENT') return 'CUSTOMER';
  return 'SUPPLIER';
}
export function getEntities(kind: EntityKind): CatalogEntity[] {
  const rows=readArray<CatalogEntity>(entityKeys[kind],entityDefaults[kind]);
  if(rows.some(item=>typeof item.code!=='string'||typeof item.name!=='string')) throw new Error('Dữ liệu danh mục liên quan không hợp lệ.');
  return kind==='suppliers' ? rows.map(item=>({...item,partnerType:normalizePartnerType(item.partnerType)})) : rows;
}
export function saveEntity(kind: EntityKind, value: CatalogEntity, originalCode?:string) {
  const items=getEntities(kind);
  const next={...value,code:value.code.trim(),name:value.name.trim()};
  if(!next.code||!next.name) throw new Error('Vui lòng nhập mã và tên.');
  if(originalCode && originalCode!==next.code) throw new Error('Mã đã tạo được giữ cố định để bảo toàn liên kết.');
  if(originalCode && !items.some(item=>item.code===originalCode)) throw new Error('Bản ghi không còn tồn tại.');
  if(items.some(item=>normalizeCode(item.code)===normalizeCode(next.code)&&item.code!==originalCode)) throw new Error('Mã đã tồn tại trong danh mục.');
  if(next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) throw new Error('Email chưa đúng định dạng.');
  persist(entityKeys[kind], originalCode ? items.map(item=>item.code===originalCode?next:item) : [...items,next]);
}
function requireReference(kind:EntityKind, code:string|undefined, previous?:string) {
  if(!code || code===previous) return;
  if(!getEntities(kind).some(item=>item.code===code&&item.isActive&&(kind!=='suppliers'||item.partnerType==='SUPPLIER'))) throw new Error('Đơn vị, kho hoặc nhà cung cấp không còn hoạt động. Hãy chọn lại.');
}
function cleanMaterial(value:MaterialInput, previous?:Material): Material {
  const next={...value,code:value.code?.trim(),name:value.name?.trim(),unit:value.unit?.trim(),category:value.category?.trim(),note:value.note?.trim()};
  if(!next.code||!next.name||!next.unit||!next.materialType||!next.category) throw new Error('Vui lòng nhập mã, tên, loại, nhóm vật tư và đơn vị tính.');
  if(next.code.length>100||next.name.length>200) throw new Error('Mã tối đa 100 ký tự; tên tối đa 200 ký tự.');
  requireReference('units',next.unit,previous?.unit);
  requireReference('warehouses',next.warehouseCode,previous?.warehouseCode);
  requireReference('suppliers',next.supplierCode,previous?.supplierCode);
  const {initialLotCode,...material}=next;
  // Lô trong danh mục là thông tin tra cứu; không tạo phiếu nhập hoặc tăng tồn.
  if(initialLotCode?.trim()) {
    if(!next.warehouseCode) throw new Error('Chọn kho cho thông tin lô.');
    if((previous?.lots??[]).some(lot=>normalizeCode(lot.lotCode)===normalizeCode(initialLotCode)&&lot.warehouse===next.warehouseCode)) throw new Error('Mã lô đã có tại kho này cho vật tư.');
    material.lots=[...(previous?.lots ?? []),{id:crypto.randomUUID(),lotCode:initialLotCode.trim(),warehouse:next.warehouseCode,supplierCode:next.supplierCode,date:new Date().toISOString().slice(0,10),note:'Bổ sung thông tin danh mục'}];
  } else material.lots=previous?.lots ?? material.lots;
  return material;
}
export function saveMaterials(values:MaterialInput[], originalCode?:string) {
  if(!values.length) throw new Error('Thêm ít nhất một dòng vật tư.');
  const items=getMaterials();
  const previous=originalCode?items.find(item=>item.code===originalCode):undefined;
  if(originalCode && (!previous||values.length!==1)) throw new Error('Không tìm thấy vật tư cần sửa.');
  const normalized=values.map(value=>cleanMaterial(value,previous));
  const seen=new Set(items.filter(item=>item.code!==originalCode).map(item=>normalizeCode(item.code)));
  for(const item of normalized){
    if(originalCode && originalCode!==item.code) throw new Error('Mã vật tư đã tạo không được thay đổi.');
    if(seen.has(normalizeCode(item.code))) throw new Error(`Mã vật tư “${item.code}” bị trùng. Kiểm tra các dòng và danh mục đã có.`);
    seen.add(normalizeCode(item.code));
  }
  const result=originalCode?items.map(item=>item.code===originalCode?normalized[0]:item):[...normalized,...items];
  persist(MATERIAL_KEY,result); // Ghi cả phiếu một lần: lỗi một dòng không lưu dở dang.
  return normalized;
}
export function saveMaterial(value:Material,originalCode?:string){return saveMaterials([value],originalCode);}
export function getAllLots():MaterialLotRow[] {
  const materials=getMaterials();
  const catalog=materials.flatMap(material=>(material.lots??[]).map(lot=>({...lot,materialCode:material.code,materialName:material.name,source:'Danh mục'})));
  interface Receipt {id:string;documentNumber:string;documentDate:string;warehouseCode:string;inboundParty?:string;status:string;lotCode?:string;materials?:{materialCode?:string;materialName?:string;lotCode?:string;quantity?:number}[]}
  const receipts=readArray<Receipt>('wms_mock_goods_receipts',[]);
  const received=receipts.filter(receipt=>receipt.status==='recorded'||receipt.status==='cancelled').flatMap(receipt=>(receipt.materials??[]).filter(line=>line.materialCode&&(line.lotCode||receipt.lotCode)).map((line,index)=>({
    id:`receipt-${receipt.id}-${index}`,lotCode:line.lotCode||receipt.lotCode!,warehouse:receipt.warehouseCode,date:receipt.documentDate,quantity:line.quantity,
    documentNumber:receipt.documentNumber,status:receipt.status as 'recorded'|'cancelled',materialCode:line.materialCode!,materialName:line.materialName||materials.find(item=>item.code===line.materialCode)?.name||'',source:'Phiếu nhập',
  })));
  return [...received,...catalog].sort((a,b)=>b.date.localeCompare(a.date));
}
export function getMaterialLots(code:string){return getAllLots().filter(item=>item.materialCode===code);}
