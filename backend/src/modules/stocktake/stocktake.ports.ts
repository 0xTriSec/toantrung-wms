import type { Prisma } from '@prisma/client';

/** Stocktake-owned validation contract. Owner adapters must validate in the supplied transaction. */
export interface StocktakeCatalogPort {
  /**
   * Validate kho bằng id HOẶC warehouseCode (ví dụ KCTY, KHOTP, THUHOI),
   * trả về warehouse id chuẩn để snapshot tồn và tạo phiếu.
   */
  validateWarehouse(
    tx: Prisma.TransactionClient,
    warehouseIdOrCode: string,
  ): Promise<string>;
  /**
   * Validate vật tư/lô, chấp nhận batch id HOẶC batch_code (mã lô do Kế toán kho tự nhập).
   * Trả về materialCode + batchId chuẩn để snapshot tồn và tạo dòng.
   */
  validateLine(
    tx: Prisma.TransactionClient,
    materialCode: string,
    batchIdOrCode?: string | null,
  ): Promise<{ materialCode: string; batchId: string | null }>;
}
export interface StocktakeAdapters {
  catalog: StocktakeCatalogPort;
}
export const STOCKTAKE_ADAPTERS = Symbol('STOCKTAKE_ADAPTERS');
