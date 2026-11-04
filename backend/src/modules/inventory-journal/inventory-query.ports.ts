export const INVENTORY_QUERY_SOURCE = Symbol('INVENTORY_QUERY_SOURCE');

export interface InventoryScope {
  materialCode?: string;
  lotCode?: string;
  warehouseCode?: string;
  projectCode?: string;
  stockType?: 'MATERIAL' | 'TOOL' | 'RECOVERED';
}

/** Canonical posted ledger line, including opening entries and signed reversals.
 * Never return drafts, rejected goods, or duplicate voucher joins.
 */
export interface InventoryMovement {
  id: string;
  documentDate: string; // YYYY-MM-DD, business date in Asia/Ho_Chi_Minh
  sequence: string; // unique canonical posting order for equal business dates
  documentNumber: string;
  operationType: string;
  direction: 'IN' | 'OUT';
  quantity: string; // positive, exact decimal
  materialCode: string;
  materialName: string;
  unit: string;
  lotCode: string | null;
  lotId?: string | null;
  warehouseCode: string;
  projectCode: string | null;
  stockType: 'MATERIAL' | 'TOOL' | 'RECOVERED';
  partnerCode: string | null;
  spctCode: string | null;
  description: string | null;
  status: string;
  sourceType?: string;
  sourceId?: string;
  performedById?: string;
}

export interface InventorySnapshot {
  asOf: string;
  movements: readonly InventoryMovement[];
}

/** Read from the ONE Inventory Core ledger in one consistent DB snapshot.
 * Include ALL history through `through` (inclusive), not only the requested period.
 * Apply scope in SQL; never truncate silently. Reject oversized scans with 503.
 * Opening/migration balances MUST be represented by canonical opening entries.
 */
export interface InventoryQuerySource {
  read(scope: InventoryScope, through: string): Promise<InventorySnapshot>;
}
