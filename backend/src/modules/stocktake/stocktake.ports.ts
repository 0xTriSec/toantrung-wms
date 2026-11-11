import type { Prisma } from '@prisma/client';

/** Stocktake-owned validation contract. Owner adapters must validate in the supplied transaction. */
export interface StocktakeCatalogPort {
  validateWarehouse(
    tx: Prisma.TransactionClient,
    warehouseId: string,
  ): Promise<void>;
  validateLine(
    tx: Prisma.TransactionClient,
    materialCode: string,
    batchId?: string | null,
  ): Promise<void>;
}
export interface StocktakeAdapters {
  catalog: StocktakeCatalogPort;
}
export const STOCKTAKE_ADAPTERS = Symbol('STOCKTAKE_ADAPTERS');
