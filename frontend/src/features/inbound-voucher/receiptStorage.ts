import { getMockReceipt, mockReceipts } from './mockReceipts';

import type { SavedReceipt } from './receiptForm.types';
import { recordInboundCancellation } from './inboundStockLedger';

const STORAGE_KEY = 'wms_mock_goods_receipts';

function assertUniqueDocumentNumber(receipt: SavedReceipt, saved: SavedReceipt[]) {
  const code = receipt.documentNumber.trim().toUpperCase();
  if (!code) return;
  const savedIds = new Set(saved.map(item => item.id));
  const documents = [...saved, ...mockReceipts.filter(item => !savedIds.has(item.id))];
  if (documents.some(item =>
    item.id !== receipt.id && item.documentNumber.trim().toUpperCase() === code
  )) {
    throw new Error('Số chứng từ đã tồn tại. Hãy kiểm tra trước khi lưu.');
  }
}

export function getSavedReceipts(strict = false): SavedReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item.id !== 'string' || !Array.isArray(item.materials))) {
      throw new Error('Dữ liệu phiếu nhập không hợp lệ.');
    }
    return parsed as SavedReceipt[];
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

export function saveReceipt(receipt: SavedReceipt): void {
  const receipts = getSavedReceipts(true);
  assertUniqueDocumentNumber(receipt, receipts);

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
  const receipts = getSavedReceipts(true);
  assertUniqueDocumentNumber(receipt, receipts);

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

  const receipts = getSavedReceipts(true);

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

  if (target.status === 'recorded') recordInboundCancellation(target);

  return true;
}

// Display-only samples do not write to browser storage until explicitly edited.
export function getReceiptById(id: string): SavedReceipt | undefined {
  return getSavedReceipts().find(item => item.id === id) ?? getMockReceipt(id);
}
export function getReceiptDocuments(): SavedReceipt[] {
  const saved = getSavedReceipts(true);
  const ids = new Set(saved.map(item => item.id));
  return [...saved, ...mockReceipts.filter(item => !ids.has(item.id)).map(item => getMockReceipt(item.id)!)];
}
