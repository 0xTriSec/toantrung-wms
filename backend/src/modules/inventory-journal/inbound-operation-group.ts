import { InventoryMovement } from './inventory-query.ports';

/**
 * BA 2026-11-30 — nhóm nghiệp vụ NHẬP dùng chung với FE
 * (`frontend/src/features/inventory/journalOperationGroup.ts`).
 * Giữ nguyên contract `operationType`: client cũ gửi mã thô (PURCHASE/IN/...)
 * vẫn đi nhánh cũ; client mới gửi nhóm BA thì suy từ field có sẵn của movement.
 * Không đổi schema DB, không thêm field mới vào response.
 */
export const INBOUND_OPERATION_GROUP_PREFIX = 'BA:';

export type InboundOperationGroup = 'PURCHASE' | 'FINISHED' | 'WARRANTY' | 'RETURN' | 'OTHER';

/**
 * Chỉ các giá trị có prefix `BA:` MỚI được hiểu là nhóm BA. Mã thô cũ như
 * `PURCHASE`/`IN`/`RECEIPT` vẫn đi nhánh so sánh `operationType` chính xác
 * -> client cũ không bị đổi hành vi (zero-regression).
 */
export function parseInboundOperationGroup(
  value: string,
): InboundOperationGroup | null {
  if (!value.startsWith(INBOUND_OPERATION_GROUP_PREFIX)) return null;
  const group = value.slice(INBOUND_OPERATION_GROUP_PREFIX.length);
  return INBOUND_OPERATION_GROUP_VALUES.includes(group as InboundOperationGroup)
    ? (group as InboundOperationGroup)
    : null;
}

const INBOUND_OPERATION_GROUP_VALUES: readonly InboundOperationGroup[] = [
  'PURCHASE',
  'FINISHED',
  'WARRANTY',
  'RETURN',
  'OTHER',
];

export function classifyInboundOperation(
  row: Pick<
    InventoryMovement,
    'operationType' | 'direction' | 'partnerCode' | 'description'
  >,
): InboundOperationGroup | null {
  const tx = row.operationType.toLocaleLowerCase('vi');
  const note = (row.description ?? '').toLocaleLowerCase('vi').trim();
  if (tx === 'return' || tx === 'project_return') return 'RETURN';
  if (
    tx !== 'in' &&
    tx !== 'reverse_in' &&
    tx !== 'purchase' &&
    tx !== 'purchase_receipt' &&
    tx !== 'receipt'
  ) {
    return null;
  }
  if (note.includes('bảo hành') || note.includes('bao hanh') || note.includes('thay thế') || note.includes('thay the')) return 'WARRANTY';
  if (note.includes('thành phẩm') || note.includes('thanh pham') || note.includes('sản phẩm') || note.includes('san pham')) return 'FINISHED';
  if (row.partnerCode?.trim()) return 'PURCHASE';
  if (tx === 'purchase' || tx === 'purchase_receipt' || tx === 'receipt') return 'PURCHASE';
  return 'OTHER';
}
