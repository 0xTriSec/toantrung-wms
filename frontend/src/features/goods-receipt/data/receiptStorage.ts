import type { SavedReceipt } from '../types/receiptForm.types';

const RECEIPT_KEY = 'wms_mock_goods_receipts';
export function getSavedReceipts(): SavedReceipt[] {
  const raw = localStorage.getItem(RECEIPT_KEY);
  if (!raw) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some(receipt => !receipt || !Array.isArray(receipt.materials))) {
    throw new Error('Dữ liệu phiếu tiếp nhận không hợp lệ.');
  }
  return parsed as SavedReceipt[];
}

export function saveCount(
  snapshot: SavedReceipt,
  lineIndex: number,
  quantity: number | null,
): void {
  if (quantity === null || !Number.isFinite(quantity) || quantity < 0) {
    throw new Error('Nhập số lượng thực nhận hợp lệ, từ 0 trở lên.');
  }

  const receipts = getSavedReceipts();
  const current = receipts.find(receipt => receipt.id === snapshot.id);
  const line = current?.materials[lineIndex];
  if (current?.status !== 'draft' || !line || JSON.stringify(current.materials) !== JSON.stringify(snapshot.materials)) {
    throw new Error('Phiếu đã thay đổi. Hãy tải lại trước khi lưu.');
  }
  if (line.qualityResult !== 'passed') {
    throw new Error('Vật tư cần đạt kiểm tra chất lượng trước khi kiểm đếm.');
  }

  const materials = current.materials.map((item, index) =>
    index === lineIndex ? { ...item, countedQuantity: quantity } : item,
  );
  localStorage.setItem(RECEIPT_KEY, JSON.stringify(
    receipts.map(receipt => receipt.id === current.id ? { ...current, materials } : receipt),
  ));
}
