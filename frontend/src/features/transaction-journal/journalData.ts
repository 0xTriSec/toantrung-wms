import type { SavedReceipt } from '../inbound-voucher/receiptForm.types';
import type { InboundVoucher as InboundApiVoucher } from '../inbound-voucher/inboundVoucherApi';
import type { JournalMovement } from '../inventory/journalApi';
import { getReceiptDocuments, getSavedReceipts } from '../inbound-voucher/receiptStorage';
import type { OutboundStatus, OutboundType, OutboundVoucher } from '../outbound-voucher/OutboundList';
import type { OutboundApiVoucher } from '../outbound-voucher/outboundVoucherApi';
import { getOutboundVoucherDocuments, getPersistedOutboundVoucherDocuments } from '../outbound-voucher/outboundStorage';

export type JournalDirection = 'IN' | 'OUT';
export type JournalStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'RECORDED' | 'COMPLETED' | 'CANCELLED';

export interface JournalEntry {
  id: string;
  sourceId: string;
  direction: JournalDirection;
  documentNumber: string;
  documentDate: string;
  operationCode: string;
  operationLabel: string;
  warehouseCode: string;
  party: string;
  lineCount: number;
  totalQuantity: number;
  actor: string;
  status: JournalStatus;
  description: string;
  searchText: string;
}

const inboundTypeLabels: Record<string, string> = {
  purchase: 'Nhập mua',
  production: 'Nhập thành phẩm',
  return: 'Nhập vật tư trả lại',
  recovered: 'Nhập vật tư thu hồi',
  warranty: 'Nhập hàng bảo hành',
  other: 'Nhập khác',
  'Mua hàng': 'Nhập mua',
  'Nhập thành phẩm': 'Nhập thành phẩm',
};

const outboundTypeLabels: Record<OutboundType, string> = {
  PROJECT: 'Xuất cho công trình',
  INTERNAL: 'Xuất nội bộ',
  LOAN: 'Cho mượn',
  WARRANTY: 'Xuất bảo hành',
  DISPLAY: 'Xuất trưng bày',
};

const inboundStatusMap: Record<SavedReceipt['status'], JournalStatus> = {
  draft: 'DRAFT',
  recorded: 'RECORDED',
  cancelled: 'CANCELLED',
};

const outboundStatusMap: Record<OutboundStatus, JournalStatus> = {
  DRAFT: 'DRAFT',
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

function normalizeStatus(status: string, direction: JournalDirection): JournalStatus {
  const normalized = status.toUpperCase();
  if (normalized === 'DRAFT') return 'DRAFT';
  if (normalized === 'PENDING') return 'PENDING';
  if (normalized === 'APPROVED') return 'APPROVED';
  if (normalized === 'CANCELLED' || normalized === 'CANCELED') return 'CANCELLED';
  if (normalized === 'COMPLETED') return 'COMPLETED';
  if (normalized === 'CONFIRMED' || normalized === 'RECORDED') {
    return direction === 'OUT' ? 'COMPLETED' : 'RECORDED';
  }
  return direction === 'OUT' ? 'PENDING' : 'DRAFT';
}

export const journalStatusLabels: Record<JournalStatus, string> = {
  DRAFT: 'Nháp',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  RECORDED: 'Đã ghi nhận',
  COMPLETED: 'Đã xuất kho',
  CANCELLED: 'Đã hủy',
};

export function journalStatusTone(status: JournalStatus): 'green' | 'orange' | 'red' | 'blue' | 'gray' {
  if (status === 'RECORDED' || status === 'COMPLETED') return 'green';
  if (status === 'PENDING') return 'orange';
  if (status === 'CANCELLED') return 'red';
  if (status === 'APPROVED') return 'blue';
  return 'gray';
}

function buildSearchText(entry: Omit<JournalEntry, 'searchText'>): string {
  return [
    entry.documentNumber,
    entry.operationLabel,
    entry.warehouseCode,
    entry.party,
    entry.actor,
    entry.description,
    journalStatusLabels[entry.status],
  ].filter(Boolean).join(' ').toLocaleLowerCase('vi');
}

function inboundEntry(receipt: SavedReceipt): JournalEntry {
  const base: Omit<JournalEntry, 'searchText'> = {
    id: `IN-${receipt.id}`,
    sourceId: receipt.id,
    direction: 'IN',
    documentNumber: receipt.documentNumber || 'Chưa có số CT',
    documentDate: receipt.documentDate,
    operationCode: receipt.receiptType || 'other',
    operationLabel: inboundTypeLabels[receipt.receiptType] ?? receipt.receiptType ?? 'Nhập kho',
    warehouseCode: receipt.warehouseCode || '—',
    party: receipt.inboundParty || '—',
    lineCount: receipt.materials.length,
    totalQuantity: receipt.materials.reduce((sum, material) => sum + (material.quantity ?? 0), 0),
    actor: receipt.confirmedBy || 'Chưa xác nhận',
    status: inboundStatusMap[receipt.status],
    description: receipt.description || '—',
  };
  return { ...base, searchText: buildSearchText(base) };
}

function outboundEntry(voucher: OutboundVoucher): JournalEntry {
  const base: Omit<JournalEntry, 'searchText'> = {
    id: `OUT-${voucher.id}`,
    sourceId: voucher.id,
    direction: 'OUT',
    documentNumber: voucher.code,
    documentDate: voucher.date,
    operationCode: voucher.type,
    operationLabel: outboundTypeLabels[voucher.type],
    warehouseCode: voucher.warehouse || '—',
    party: voucher.receiver || '—',
    lineCount: voucher.items.length,
    totalQuantity: voucher.items.reduce((sum, item) => sum + item.quantity, 0),
    actor: voucher.createdBy || '—',
    status: outboundStatusMap[voucher.status],
    description: voucher.description || '—',
  };
  return { ...base, searchText: buildSearchText(base) };
}

export function buildJournalEntries(receipts: SavedReceipt[], outboundVouchers: OutboundVoucher[]): JournalEntry[] {
  return [
    ...receipts.map(inboundEntry),
    ...outboundVouchers.map(outboundEntry),
  ].sort((left, right) => (
    right.documentDate.localeCompare(left.documentDate)
    || right.documentNumber.localeCompare(left.documentNumber)
  ));
}

export function buildInboundApiEntries(vouchers: InboundApiVoucher[]): JournalEntry[] {
  return vouchers.map((voucher) => {
    const base: Omit<JournalEntry, 'searchText'> = {
      id: `API-IN-${voucher.id}`,
      sourceId: voucher.id,
      direction: 'IN',
      documentNumber: voucher.receiptNumber || `PN-${voucher.id.slice(0, 8).toUpperCase()}`,
      documentDate: voucher.receivedDate,
      operationCode: 'INBOUND',
      operationLabel: 'Nhập kho',
      warehouseCode: voucher.warehouseId || '—',
      party: voucher.supplierId || '—',
      lineCount: voucher.lines.length,
      totalQuantity: voucher.lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0),
      actor: voucher.confirmedBy || voucher.createdBy || '—',
      status: normalizeStatus(voucher.status, 'IN'),
      description: voucher.note || '—',
    };
    return { ...base, searchText: buildSearchText(base) };
  });
}

export function buildOutboundApiEntries(vouchers: OutboundApiVoucher[]): JournalEntry[] {
  return vouchers.map((voucher) => {
    const base: Omit<JournalEntry, 'searchText'> = {
      id: `API-OUT-${voucher.id}`,
      sourceId: voucher.id,
      direction: 'OUT',
      documentNumber: voucher.issueNumber || `PX-${voucher.id.slice(0, 8).toUpperCase()}`,
      documentDate: String(voucher.issueDate || voucher.createdAt).slice(0, 10),
      operationCode: voucher.projectId ? 'PROJECT' : 'OUTBOUND',
      operationLabel: voucher.projectId ? 'Xuất cho công trình' : 'Xuất kho',
      warehouseCode: voucher.warehouseId || '—',
      party: voucher.recipientId || '—',
      lineCount: voucher.lines.length,
      totalQuantity: voucher.lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0),
      actor: voucher.approvedById || voucher.createdById || '—',
      status: normalizeStatus(voucher.status, 'OUT'),
      description: voucher.projectId ? `Công trình: ${voucher.projectId}` : '—',
    };
    return { ...base, searchText: buildSearchText(base) };
  });
}

const movementOperationLabels: Record<string, string> = {
  PURCHASE_RECEIPT: 'Nhập mua',
  PROJECT_ISSUE: 'Xuất cho công trình',
  WARRANTY_ISSUE: 'Xuất gửi bảo hành',
  PROJECT_RETURN: 'Nhập hàng trả từ công trình',
  CANCELLATION_REVERSAL: 'Hoàn tồn do hủy phiếu xuất',
  RECEIPT_CANCELLATION: 'Đảo tồn do hủy phiếu nhập',
};

export function buildMovementEntries(movements: JournalMovement[]): JournalEntry[] {
  const groups = new Map<string, JournalMovement[]>();
  movements.forEach((movement) => {
    const key = `${movement.direction}-${movement.sourceId || movement.documentNumber}`;
    groups.set(key, [...(groups.get(key) ?? []), movement]);
  });

  return [...groups.values()].map((items) => {
    const first = items[0];
    const base: Omit<JournalEntry, 'searchText'> = {
      id: `LEDGER-${first.direction}-${first.sourceId || first.documentNumber}`,
      sourceId: first.sourceId || first.id,
      direction: first.direction,
      documentNumber: first.documentNumber,
      documentDate: first.documentDate,
      operationCode: first.operationType,
      operationLabel: movementOperationLabels[first.operationType] || first.operationType,
      warehouseCode: first.warehouseCode || '—',
      party: first.partnerCode || '—',
      lineCount: items.length,
      totalQuantity: items.reduce((sum, movement) => sum + Number(movement.quantity || 0), 0),
      actor: first.performedById || '—',
      status: normalizeStatus(first.status, first.direction),
      description: first.description || '—',
    };
    return { ...base, searchText: buildSearchText(base) };
  });
}

export function mergeJournalEntries(...sources: JournalEntry[][]): JournalEntry[] {
  const merged = new Map<string, JournalEntry>();
  const aliases = new Map<string, string>();
  sources.flat().forEach((entry) => {
    const sourceKey = entry.sourceId ? `${entry.direction}-${entry.sourceId}` : '';
    const documentKey = `${entry.direction}-${entry.documentNumber}`;
    const existingKey = (sourceKey && aliases.get(sourceKey)) || aliases.get(documentKey);
    const canonicalKey = existingKey || sourceKey || documentKey;
    merged.set(canonicalKey, entry);
    if (sourceKey) aliases.set(sourceKey, canonicalKey);
    aliases.set(documentKey, canonicalKey);
  });

  return [...merged.values()]
    .sort((left, right) => (
      right.documentDate.localeCompare(left.documentDate)
      || right.documentNumber.localeCompare(left.documentNumber)
    ));
}

export function loadJournalEntries(): JournalEntry[] {
  return buildJournalEntries(getReceiptDocuments(), getOutboundVoucherDocuments());
}

export function loadPersistedJournalEntries(): JournalEntry[] {
  return buildJournalEntries(getSavedReceipts(true), getPersistedOutboundVoucherDocuments());
}
