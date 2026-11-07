
import dayjs from 'dayjs';

import type { GoodsReceipt } from './receipt.types';
import type { SavedReceipt } from './receiptForm.types';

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
      documentDateIso: receipt.documentDate,
      inboundParty: receipt.inboundParty,
      materialCode: material.materialCode ?? '',
      materialName: material.materialName ?? '',
      lotCode: material.lotCode || (index === 0 ? receipt.lotCode ?? undefined : undefined),
      materialGroup: material.materialGroup ?? '',
      quantity: material.quantity ?? 0,
      unit: material.unit ?? '',
      warehouseCode: receipt.warehouseCode,
      receiptType: receipt.receiptType,
      confirmedBy: receipt.confirmedBy ?? null,
      status: receipt.status,
    }));
  });
}
