import type { OutboundReturnRecord } from './OutboundReturn';
import type { OutboundVoucher } from './OutboundList';
import type { StockTransaction, WarehouseCode } from '../inventory/inventoryData';
import { toVietnameseDate } from '../../services/mockStockLedger';

export function isPositiveQuantity(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function isOverAvailable(quantity: number, available: number): boolean {
  return isPositiveQuantity(quantity) && quantity > available;
}

export function buildOutboundTransactions(voucher: OutboundVoucher): StockTransaction[] {
  return voucher.items.map((item) => ({
    date: toVietnameseDate(voucher.date),
    voucher: voucher.code,
    materialCode: item.materialCode,
    materialName: item.materialName,
    unit: item.unit,
    type: 'out',
    operationType: voucher.type === 'WARRANTY' ? 'WARRANTY_ISSUE' : 'PROJECT_ISSUE',
    stockType: voucher.warehouse === 'THUHOI' ? 'RECOVERED' : 'MATERIAL',
    quantity: item.quantity,
    unitPrice: item.unitPrice ?? 0,
    amount: item.amount ?? (item.unitPrice ?? 0) * item.quantity,
    warehouse: voucher.warehouse as WarehouseCode,
    projectCode: voucher.projectCode,
    spctCode: voucher.spctCode,
    contractCode: voucher.contractCode,
    departmentCode: voucher.departmentCode,
    lotCode: item.lotCode,
    description: voucher.description || `Xuất kho theo phiếu ${voucher.code}`,
    partner: voucher.receiver,
  }));
}

export function buildReturnTransaction(record: OutboundReturnRecord): StockTransaction {
  return {
    date: toVietnameseDate(record.returnDate),
    voucher: record.returnCode,
    materialCode: record.materialCode,
    materialName: record.materialName,
    unit: record.unit,
    type: 'in',
    operationType: 'PROJECT_RETURN',
    stockType: record.receivingWarehouse === 'THUHOI' ? 'RECOVERED' : 'MATERIAL',
    quantity: record.quantity,
    unitPrice: 0,
    amount: 0,
    warehouse: record.receivingWarehouse,
    projectCode: record.projectCode,
    lotCode: record.lotCode,
    description: `Hàng trả từ ${record.voucherCode}: ${record.reason}`,
    partner: record.receiver,
  };
}

export function buildCancellationTransactions(voucher: OutboundVoucher): StockTransaction[] {
  return buildOutboundTransactions(voucher).map((item) => ({
    ...item,
    voucher: `HUY-${voucher.code}`,
    type: 'in' as const,
    operationType: 'CANCELLATION_REVERSAL' as const,
    description: `Hoàn tồn do hủy phiếu xuất ${voucher.code}`,
  }));
}
