/**
 * Cross-module posting contract. This is a transport-neutral boundary only;
 * the persistence adapter and transaction behavior depend on the DB Owner's
 * schema baseline and are intentionally not implemented yet.
 */
export const INVENTORY_POSTING = Symbol('INVENTORY_POSTING');

export type InventorySourceType = 'INBOUND_VOUCHER' | 'OUTBOUND_VOUCHER';

export interface InventoryPostingLine {
  /** String identifiers keep callers independent of the eventual DB key type. */
  sourceLineId: string;
  materialId: string;
  /** Null/omitted means untracked lot; confirm this policy with the DB Owner. */
  lotId?: string | null;
  /** Positive base-unit quantity as a decimal string; precision remains to be agreed. */
  quantity: string;
}

export interface InventoryPostingRequest {
  sourceType: InventorySourceType;
  sourceDocumentId: string;
  /** AuthUser.id from the existing Authentication request context. */
  actorId?: string;
  lines: InventoryPostingLine[];
}

export type InboundPostingRequest = Omit<
  InventoryPostingRequest,
  'sourceType'
> & {
  sourceType: 'INBOUND_VOUCHER';
};

export type OutboundPostingRequest = Omit<
  InventoryPostingRequest,
  'sourceType'
> & {
  sourceType: 'OUTBOUND_VOUCHER';
};

export interface PostedMovementReference {
  movementId: string;
  sourceLineId: string;
}

export interface InventoryPostingResult {
  movements: PostedMovementReference[];
}

export interface InventoryPostingPort {
  postInbound(request: InboundPostingRequest): Promise<InventoryPostingResult>;
  postOutbound(
    request: OutboundPostingRequest,
  ): Promise<InventoryPostingResult>;
}
