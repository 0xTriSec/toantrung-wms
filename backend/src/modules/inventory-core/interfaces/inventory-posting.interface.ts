import type { Prisma } from '@prisma/client';

export type InventorySourceType =
  | 'INBOUND_VOUCHER'
  | 'OUTBOUND_VOUCHER'
  | 'GOODS_RECEIPT'
  | 'GOODS_ISSUE'
  | 'MATERIAL_RETURN'
  /**
   * Bút toán điều chỉnh sinh ra khi DUYỆT đợt kiểm kê (BR-010).
   * Hướng nhập/xuất do dấu của delta quyết định: delta > 0 -> ghi `IN`,
   * delta < 0 -> ghi `OUT`. Dùng chung `postInbound`/`postOutbound` nên
   * `transaction_type` vẫn là IN/OUT -> `INVENTORY_QUERY_POLICY` map sẵn.
   */
  | 'STOCKTAKE_ADJUSTMENT';

/** A transaction supplied by the voucher repository; Inventory Core never commits it. */
export interface InventoryTransactionContext {
  readonly context: Prisma.TransactionClient;
}

export interface InventoryPostingLine {
  /** Stable voucher-line ID. If omitted, the 1-based line position is used. */
  lineKey?: string;
  /** Material database ID or unique material code. */
  materialId: string;
  /** Batch database ID or batch code. Omit for unbatched stock. */
  lotId?: string | null;
  /** Positive decimal quantity with up to 3 fractional digits. */
  quantity: string;
  /** Đơn giá mua (Decimal 18,2). Sổ cái nhập kho ghi nhận để tính thành tiền. */
  unitPrice?: string;
}

export interface InventoryPostingInput {
  sourceType: InventorySourceType;
  sourceId: string;
  warehouseId: string;
  transactionDate: string | Date;
  performedById: string;
  projectId?: string | null;
  lines: readonly InventoryPostingLine[];
}

export interface InventoryBalanceQuery {
  warehouseId: string;
  materialId: string;
  lotId?: string | null;
}

/** Shared inbound/outbound contract. Call inside the voucher's database transaction. */
export interface InventoryPostingPort {
  postInbound(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void>;
  postOutbound(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void>;
  postReturn(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void>;
}
