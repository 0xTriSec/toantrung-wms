import type { StockTransaction, WarehouseCode } from '../inventory/inventoryData';
import {
  appendMockStockTransactions,
  readMockStockTransactions,
  saveMockStockTransactions,
  toVietnameseDate,
} from '../../services/mockStockLedger';
import type { SavedReceipt } from './receiptForm.types';

function warehouseCode(value: string): WarehouseCode {
  if (value === 'KCTY' || value === 'KHOTP' || value === 'THUHOI') return value;
  throw new Error('Kho nhập không hợp lệ.');
}

export function receiptToStockTransactions(receipt: SavedReceipt): StockTransaction[] {
  return receipt.materials.map((line) => {
    const quantity = line.countedQuantity ?? line.quantity ?? 0;
    const unitPrice = line.unitPrice ?? 0;
    return {
      date: toVietnameseDate(receipt.documentDate),
      voucher: receipt.documentNumber,
      materialCode: line.materialCode ?? '',
      materialName: line.materialName,
      unit: line.unit,
      type: 'in' as const,
      operationType: 'PURCHASE_RECEIPT' as const,
      stockType: receipt.receiptType === 'recovered' ? 'RECOVERED' as const : 'MATERIAL' as const,
      quantity,
      unitPrice,
      cost: line.cost,
      amount: quantity * unitPrice + (line.cost ?? 0),
      warehouse: warehouseCode(receipt.warehouseCode),
      projectCode: line.projectCode,
      spctCode: line.projectCode,
      contractCode: line.contractCode,
      departmentCode: line.counterAccount,
      lotCode: line.lotCode,
      description: receipt.description || `Nhập ${line.materialName ?? line.materialCode ?? 'vật tư'}`,
      partner: receipt.inboundParty,
    };
  }).filter((item) => item.materialCode && item.quantity > 0);
}

export function recordInboundStock(receipt: SavedReceipt): void {
  appendMockStockTransactions(receiptToStockTransactions(receipt));
}

export function recordInboundCancellation(receipt: SavedReceipt): void {
  const existing = readMockStockTransactions();
  const hasRecordedStock = existing.some((item) => (
    item.voucher === receipt.documentNumber &&
    item.type === 'in' &&
    item.operationType === 'PURCHASE_RECEIPT'
  ));
  if (!hasRecordedStock) return;

  appendMockStockTransactions(receiptToStockTransactions(receipt).map((item) => ({
    ...item,
    type: 'out' as const,
    operationType: 'RECEIPT_CANCELLATION' as const,
    description: `Đảo tồn do hủy phiếu nhập ${receipt.documentNumber}`,
  })));
}

export function syncInboundStockAfterEdit(previous: SavedReceipt, next: SavedReceipt): void {
  const existing = readMockStockTransactions();
  const belongsToPreviousReceipt = (item: StockTransaction) => (
    item.voucher === previous.documentNumber &&
    (item.operationType === 'PURCHASE_RECEIPT' || item.operationType === 'RECEIPT_CANCELLATION')
  );
  if (!existing.some(belongsToPreviousReceipt)) return;

  saveMockStockTransactions(existing.filter((item) => !belongsToPreviousReceipt(item)));
  recordInboundStock(next);
}
