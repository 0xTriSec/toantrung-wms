import type { ReceiptMaterialFormValue } from './receiptForm.types';
/** Chỉ gọi sau khi kiểm tra đủ điều kiện xác nhận. Không ghi localStorage. */
export function assignConfirmedLot(materials: ReceiptMaterialFormValue[], now = new Date()) {
 const date = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
 const lotCode = `LOT-${date}-${crypto.randomUUID().toUpperCase()}`;
 return { lotCode, materials: materials.map((line, index) => ({ ...line,
   supplierLotCode: line.supplierLotCode ?? line.lotCode,
   lotCode: index === 0 ? lotCode : `${lotCode}-${index + 1}`,
 })) };
}
