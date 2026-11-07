import type { ReceiptMaterialFormValue } from './receiptForm.types';

/** Chuẩn hóa mã lô do Kế toán kho nhập trước khi ghi nhận phiếu. */
export function assignConfirmedLot(materials: ReceiptMaterialFormValue[]) {
  const normalized = materials.map((line) => ({
    ...line,
    supplierLotCode: line.supplierLotCode?.trim() || undefined,
    lotCode: line.lotCode?.trim(),
  }));

  if (normalized.some((line) => !line.lotCode)) {
    throw new Error('Vui lòng nhập mã lô cho tất cả vật tư trước khi xác nhận nhập kho.');
  }

  return {
    lotCode: normalized[0]?.lotCode ?? null,
    materials: normalized,
  };
}
