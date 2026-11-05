export interface Material { code: string; name: string; unit: string; category: string; isActive: boolean; note?: string }
const KEY = 'wms_material_catalog_v1';
const defaults: Material[] = [
 {code:'BG 17.02.2026',name:'Kéo dây mạng BG 17.02.2026',unit:'Gói',category:'Vật tư',isActive:true},
 {code:'MH LCD 4.3INCH',name:'Màn hình LCD 4.3inch HDMI',unit:'Cái',category:'Vật tư',isActive:true},
 {code:'USB3.0',name:'USB 3.0 LAN UG',unit:'Cái',category:'Vật tư',isActive:true},
];
export function getMaterials(): Material[] {
 const raw=localStorage.getItem(KEY);
 const stored: Material[]=raw ? JSON.parse(raw) : defaults;
 if (!Array.isArray(stored)) throw new Error('Dữ liệu danh mục không hợp lệ.');
 return stored;
}
export function saveMaterial(value: Material, originalCode?: string) {
 const items=getMaterials();
 const next={...value,code:value.code.trim(),name:value.name.trim(),unit:value.unit.trim(),category:(value.category ?? '').trim()};
 if (!next.code || !next.name || !next.unit) throw new Error('Nhập đủ mã, tên và đơn vị tính.');
 if (originalCode && next.code!==originalCode) throw new Error('Không đổi mã vật tư đã tạo để giữ tham chiếu.');
 if (items.some(item=>item.code.toLocaleLowerCase()===next.code.toLocaleLowerCase() && item.code!==originalCode)) throw new Error('Mã vật tư đã tồn tại.');
 if (originalCode && !items.some(item=>item.code===originalCode)) throw new Error('Vật tư không còn tồn tại.');
 localStorage.setItem(KEY,JSON.stringify(originalCode ? items.map(item=>item.code===originalCode ? next : item) : [...items,next]));
}
interface MaterialReceiptLine {
  materialCode?: string;
  lotCode?: string;
  quantity?: number;
}

interface MaterialReceipt {
  id: string;
  documentNumber: string;
  documentDate: string;
  warehouseCode: string;
  status: 'draft' | 'recorded' | 'cancelled';
  lotCode: string | null;
  materials: MaterialReceiptLine[];
}

const RECEIPT_STORAGE_KEY = 'wms_mock_goods_receipts';

export function getMaterialLots(code: string) {
  const raw = localStorage.getItem(RECEIPT_STORAGE_KEY);

  const receipts: MaterialReceipt[] = raw
    ? JSON.parse(raw)
    : [];

  if (!Array.isArray(receipts)) {
    throw new Error('Dữ liệu phiếu nhập không hợp lệ.');
  }

  return receipts
    .filter((receipt) => receipt.status !== 'draft')
    .flatMap((receipt) =>
      receipt.materials.flatMap((line, index) =>
        line.materialCode !== code
          ? []
          : [
              {
                id: `${receipt.id}-${index}`,
                documentNumber: receipt.documentNumber,
                date: receipt.documentDate,
                lotCode:
                  line.lotCode ||
                  receipt.lotCode ||
                  'Chưa có mã lô',
                warehouse: receipt.warehouseCode,
                quantity: line.quantity ?? 0,
                status: receipt.status,
              },
            ],
      ),
    );
}