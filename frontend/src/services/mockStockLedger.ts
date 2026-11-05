import type { StockTransaction } from '../features/inventory/inventoryData';

export const MOCK_STOCK_TRANSACTION_KEY = 'toantrung_wms_stock_transactions_v1';

export function readMockStockTransactions(): StockTransaction[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(MOCK_STOCK_TRANSACTION_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as StockTransaction[] : [];
  } catch {
    return [];
  }
}

export function saveMockStockTransactions(transactions: StockTransaction[]): void {
  window.localStorage.setItem(MOCK_STOCK_TRANSACTION_KEY, JSON.stringify(transactions));
}

export function appendMockStockTransactions(transactions: StockTransaction[]): void {
  const existing = readMockStockTransactions();
  const keys = new Set(existing.map(transactionKey));
  const additions = transactions.filter((item) => !keys.has(transactionKey(item)));
  saveMockStockTransactions([...existing, ...additions]);
}

function transactionKey(item: StockTransaction): string {
  return [item.voucher, item.materialCode, item.lotCode ?? '', item.type].join('::');
}

export function toVietnameseDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}
