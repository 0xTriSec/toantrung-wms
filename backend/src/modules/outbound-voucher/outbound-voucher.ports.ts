import type { GoodsIssueDetail, GoodsIssueNote, Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';

/** Implemented by the catalog owner. IDs must be canonical, active and checked in tx.
 * validateLine must reject batches belonging to a different material.
 * No database access to another module's owned models is performed here.
 */
export interface WarehouseCatalogPort {
  validateRecipient(tx: Prisma.TransactionClient, id: string): Promise<void>;
  validateWarehouse(
    tx: Prisma.TransactionClient,
    warehouseId: string,
  ): Promise<void>;
  validateLine(
    tx: Prisma.TransactionClient,
    materialCode: string,
    batchId?: string | null,
  ): Promise<void>;
  validateProject(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<void>;
}

export type OutboundDocument = GoodsIssueNote & {
  details: Array<GoodsIssueDetail & { material?: { code: string; name: string; unit: string; category: string } | null }>;
  warehouse?: { warehouseCode: string; warehouseName: string } | null;
  project?: { code: string; name: string } | null;
  recipient?: { code: string; name: string } | null;
  createdBy?: { username: string; fullName: string } | null;
};

export interface OutboundPolicyPort {
  /** Must verify immutable approval, recipient Ma KH, contract/document date and
   * full line content from trusted server-side evidence, in the same transaction.
   * Return false if approval cannot be independently verified. Never trust status alone.
   */
  canConfirm(
    tx: Prisma.TransactionClient,
    document: OutboundDocument,
    actor: AuthUser,
  ): Promise<boolean>;
  /** Sales scope remains unconfirmed: absent adapter means sales reads are denied.
   * Filter must cover visibility and may not expose pricing. Responses contain no prices.
   */
  salesReadScope?(actor: AuthUser): Promise<Prisma.GoodsIssueNoteWhereInput>;
}
export interface OutboundAdapters {
  catalog: WarehouseCatalogPort;
  policy?: OutboundPolicyPort;
}
export const OUTBOUND_ADAPTERS = Symbol('OUTBOUND_ADAPTERS');
