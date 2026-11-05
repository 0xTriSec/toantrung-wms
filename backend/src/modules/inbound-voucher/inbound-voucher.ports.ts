import type { CreateInboundVoucherDto, InboundVoucherResponseDto } from './inbound-voucher.dto';
import type {
  InventoryPostingPort,
  InventoryTransactionContext,
} from '../inventory-core';
export interface Actor { userId: string }
export type Permission = 'inbound:read' | 'inbound:create' | 'inbound:update' | 'inbound:confirm';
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
    list(query: {page: number; pageSize: number}): Promise<{items: InboundVoucherResponseDto[]; total: number}>;
    // Hold a DB row lock until transaction completes; return independent snapshot.
    lock(tx: Transaction, id: string): Promise<InboundVoucherResponseDto | null>;
    replace(tx: Transaction, id: string, version: number, data: CreateInboundVoucherDto): Promise<InboundVoucherResponseDto>;
    markConfirmed(tx: Transaction, id: string, version: number, actor: Actor): Promise<InboundVoucherResponseDto>;
    audit(tx: Transaction, event: {action: 'CREATE' | 'UPDATE' | 'CONFIRM'; actor: Actor; before: InboundVoucherResponseDto | null; after: InboundVoucherResponseDto}): Promise<void>;
  };
}
export const INBOUND_ADAPTERS = Symbol('INBOUND_ADAPTERS');
