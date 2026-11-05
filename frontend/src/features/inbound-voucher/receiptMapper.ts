
import dayjs from 'dayjs';

import type { GoodsReceipt } from '../goods-receipt/types/receipt.types';
import type { SavedReceipt } from '../goods-receipt/types/receiptForm.types';

export function mapSavedReceiptsToRows(
  receipts: SavedReceipt[],
): GoodsReceipt[] {
  return receipts.flatMap((receipt) => {
    const materials = receipt.materials?.length
      ? receipt.materials
      : [{}];

    return materials.map((material, index) => ({
      id: `${receipt.id}-${index}`,
      receiptId: receipt.id,
      documentNumber: receipt.documentNumber,
      documentDate: receipt.documentDate
        ? dayjs(receipt.documentDate).format('DD/MM/YYYY')
        : '',
      inboundParty: receipt.inboundParty,
      materialCode: material.materialCode ?? '',
      materialName: material.materialName ?? '',
      materialGroup: '',
      quantity: material.quantity ?? 0,
      unit: material.unit ?? '',
      warehouseCode: receipt.warehouseCode,
      receiptType: receipt.receiptType,
      confirmedBy: null,
      status: receipt.status,
    }));
  });
}
