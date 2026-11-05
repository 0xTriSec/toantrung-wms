
import type { SavedReceipt } from '../types/receiptForm.types';

const STORAGE_KEY = 'wms_mock_goods_receipts';

// 1. Lấy danh sách phiếu nhập kho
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

// 2. Tạo phiếu nhập kho mới
export function saveReceipt(receipt: SavedReceipt): void {
  const receipts = getSavedReceipts();
  if (receipts.some(item => item.id === receipt.id)) throw new Error('Phiếu đã tồn tại.');

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([receipt, ...receipts]),
  );
}

// 3. Cập nhật phiếu nhập kho đã tồn tại
export function updateReceipt(receipt: SavedReceipt): boolean {
  const receipts = getSavedReceipts();

  const receiptExists = receipts.some(
    (item) => item.id === receipt.id,
  );

  if (!receiptExists) {
    return false;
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

// 4. Hủy phiếu nhập kho (không xóa dữ liệu)

export function cancelReceipt(
  receiptId: string,
  reason: string,
): boolean {
  const trimmedReason = reason.trim();

  if (!trimmedReason) {
    return false;
  }

  const receipts = getSavedReceipts();

  const receiptToCancel = receipts.find(
    (receipt) => receipt.id === receiptId,
  );

  if (
    !receiptToCancel ||
    receiptToCancel.status === 'cancelled'
  ) {
    return false;
  }

  const updatedReceipts = receipts.map((receipt) =>
    receipt.id === receiptId
      ? {
          ...receipt,
          status: 'cancelled' as const,
          cancelReason: trimmedReason,
          cancelledAt: new Date().toISOString(),
        }
      : receipt,
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(updatedReceipts),
  );

  return true;
}

