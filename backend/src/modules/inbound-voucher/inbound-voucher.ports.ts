import type { CreateInboundVoucherDto, InboundVoucherResponseDto } from './inbound-voucher.dto';
import type {
  InventoryPostingPort,
  InventoryTransactionContext,
} from '../inventory-core';
export interface Actor { userId: string }
// BA + authorization-matrix: xem bảng kê thuộc journal:view (UC04/UC05),
// tạo/sửa/xác nhận thuộc inbound:manage (UC02).
// Hủy: KHO dùng inbound:manage để tự hủy DRAFT do mình tạo;
// KTT giữ journal:cancel — hủy mọi DRAFT và cả CONFIRMED đã ghi sổ
// (backend tự đảo tồn bằng REVERSE_IN trong cùng transaction).
export type Permission = 'journal:view' | 'inbound:manage' | 'journal:cancel';
export type Transaction = InventoryTransactionContext;
export interface InboundAdapters {
  authenticate(request: unknown): Promise<Actor | null>;
  access: { can(actor: Actor, permission: Permission): Promise<boolean> };
  catalog: { validate(tx: Transaction, data: CreateInboundVoucherDto): Promise<void> };
  inventory: Pick<InventoryPostingPort, 'postInbound'>;
  repository: {
    transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;
    create(tx: Transaction, data: CreateInboundVoucherDto, actor: Actor): Promise<InboundVoucherResponseDto>;
    get(id: string): Promise<InboundVoucherResponseDto | null>;
    list(query: {page: number; pageSize: number}): Promise<{items: InboundVoucherResponseDto[]; total: number; page: number; pageSize: number}>;
    // Hold a DB row lock until transaction completes; return independent snapshot.
    lock(tx: Transaction, id: string): Promise<InboundVoucherResponseDto | null>;
    replace(tx: Transaction, id: string, version: number, data: CreateInboundVoucherDto): Promise<InboundVoucherResponseDto>;
    markConfirmed(tx: Transaction, id: string, version: number, actor: Actor): Promise<InboundVoucherResponseDto>;
    markCancelled(tx: Transaction, id: string, version: number, cancelReason: string): Promise<InboundVoucherResponseDto>;
    audit(tx: Transaction, event: {action: 'CREATE' | 'UPDATE' | 'CONFIRM' | 'CANCEL'; actor: Actor; before: InboundVoucherResponseDto | null; after: InboundVoucherResponseDto}): Promise<void>;
  };
}
export const INBOUND_ADAPTERS = Symbol('INBOUND_ADAPTERS');
