import { getMockReceipt, mockReceipts } from './mockReceipts';

import type { SavedReceipt } from './receiptForm.types';

const STORAGE_KEY = 'wms_mock_goods_receipts';

export function getSavedReceipts(): SavedReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed)
      ? (parsed as SavedReceipt[])
      : [];
  } catch {
    return [];
  }
}

export function saveReceipt(receipt: SavedReceipt): void {
  const receipts = getSavedReceipts();

  if (receipts.some((item) => item.id === receipt.id)) {
    throw new Error('Phiếu đã tồn tại.');
  }

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([receipt, ...receipts]),
  );
}

export function updateReceipt(
  receipt: SavedReceipt,
): boolean {
  const receipts = getSavedReceipts();

  const exists = receipts.some(
    (item) => item.id === receipt.id,
  );

  if (!exists) {
    if (!getMockReceipt(receipt.id)) return false;
    saveReceipt(receipt);
    return true;
  }

  const updatedReceipts = receipts.map((item) =>
    item.id === receipt.id ? receipt : item,
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(updatedReceipts),
  );

  return true;
}

export function cancelReceipt(
  receiptId: string,
  reason: string,
): boolean {
  const trimmedReason = reason.trim();

  if (!trimmedReason) return false;

  const receipts = getSavedReceipts();

  const target = getReceiptById(receiptId);

  if (!target || target.status === 'cancelled') {
    return false;
  }

  const source = receipts.some(item => item.id === receiptId) ? receipts : [...receipts, target];
  const updatedReceipts = source.map((item) =>
    item.id === receiptId
      ? {
          ...item,
          status: 'cancelled' as const,
          cancelReason: trimmedReason,
          cancelledAt: new Date().toISOString(),
        }
      : item,
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(updatedReceipts),
  );

  return true;
}

// Display-only samples do not write to browser storage until explicitly edited.
export function getReceiptById(id: string): SavedReceipt | undefined {
  return getSavedReceipts().find(item => item.id === id) ?? getMockReceipt(id);
}
export function getReceiptDocuments(): SavedReceipt[] {
  const saved = getSavedReceipts();
  const ids = new Set(saved.map(item => item.id));
  return [...saved, ...mockReceipts.filter(item => !ids.has(item.id)).map(item => getMockReceipt(item.id)!)];
}
