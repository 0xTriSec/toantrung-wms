import type { ReceiptMaterialFormValue } from './receiptForm.types';

/** Chuẩn hóa mã lô do Kế toán kho nhập trước khi ghi nhận phiếu.
 * BE chấp nhận lotId bỏ trống (batchId null) cho lô mới chưa có trong danh mục,
 * nên không ép buộc nhập mã lô ở đây — để BE kiểm tra INVALID_BATCH khi mã sai. */
export function assignConfirmedLot(materials: ReceiptMaterialFormValue[]) {
  const normalized = materials.map((line) => ({
    ...line,
    supplierLotCode: line.supplierLotCode?.trim() || undefined,
    lotCode: line.lotCode?.trim() ? line.lotCode.trim() : undefined,
  }));

  return {
    lotCode: normalized[0]?.lotCode ?? null,
    materials: normalized,
  };
}
