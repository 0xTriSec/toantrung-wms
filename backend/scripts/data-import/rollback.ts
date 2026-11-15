/**
 * Hoan tac du lieu da nha bang cong cu nha du lieu that.
 *
 * Yeu cau theo docs/02-design/data-import-design.md muc 10.3:
 * - "Toan bo lan chay": xoa cac movement nguon goc cua cong cu nha + xoa
 *   balance dong tuong ung, trong MOT transaction.
 * - "Mot phieu": xoa movement theo `sourceId`.
 * - KHONG dung `DROP DATABASE` tren database that.
 *
 * Luu y nghiep vu: ton kho trong bang `inventories` la so du so duoc, khong
 * phai phai sinh. Xoa movement ma khong tinh lai ton se lam ton kho sai.
 * Voi vay rollback phai:
 *   1. Gom cac movement can xoa theo (kho, ma vat tu, lo).
 *   2. Tinh lai `opening_stock`, `total_imported`, `total_exported`,
 *      `closing_stock` tu toan bo movement con lai cua cap do.
 *   3. Xoa movement trong cung mot transaction.
 *
 * Pham vi:
 * - `all`    : xoa moi movement cua cong cu nha.
 * - `voucher`: xoa movement cua mot `sourceId` cu the.
 *
 * Chi xoa movement co `sourceId` nhu dau cong cu nha sinh ra:
 *   - `IN:<ngay>:<so phieu>:<ma kho>`    (phieu nhap)
 *   - `OUT:<ngay>:<so phieu>:<ma kho>`   (phieu xuat)
 *   - `OPENING_BALANCE:<ngay>:<ma kho>`  (ton dau)
 *
 * Nham lan sang du lieu van hanh that: moi movement do cong cu nha ghi deu
 * co `sourceId` theo dung dinh dang tren. Tien do `IMPORT_` tren
 * `sourceType` (thiet ke muc 11) la phu thuoc vao phe duyet schema nen
 * khong dung o day - xac dinh theo `sourceId` cho an toan hon.
 */
import { PrismaClient, Prisma } from '@prisma/client';

export type RollbackScope =
  | { kind: 'all' }
  | { kind: 'voucher'; sourceId: string };

export interface RollbackResult {
  /** So movement bi xoa. */
  deletedTransactions: number;
  /** So dong ton kho duoc tinh lai. */
  recalculatedBalances: number;
  /** Danh sach `sourceId` da bi xoa (chi khi scope = all). */
  affectedSourceIds: string[];
  durationMs: number;
}

/**
 * Kiem tra `sourceId` co do cong cu nha sinh ra khong.
 *
 * Dinh dang:
 * - `IN:<yyyy-mm-dd>:<so phieu>:<ma kho>`
 * - `OUT:<yyyy-mm-dd>:<so phieu>:<ma kho>`
 * - `OPENING_BALANCE:<yyyy-mm-dd>:<ma kho>`
 */
export function isImportSourceId(sourceId: string): boolean {
  if (sourceId.startsWith('OPENING_BALANCE:')) {
    return /^OPENING_BALANCE:\d{4}-\d{2}-\d{2}:[A-Z0-9_]+$/.test(sourceId);
  }
  return /^(?:IN|OUT):\d{4}-\d{2}-\d{2}:[^:]+:[A-Z0-9_]+$/.test(sourceId);
}

export interface RollbackOptions {
  prisma: PrismaClient;
  scope: RollbackScope;
}

/**
 * Tinh lai ton kho cho cac cap (kho, ma vat tu, lo) bi anh huong.
 *
 * Ton duoc tinh lai tu TOAN BO movement con lai, khong phai tu so du hien tai.
 * `opening_stock` giu nguyen (khong phai movement), `total_imported` va
 * `total_exported` cong don lai, `closing_stock` = opening + import - export.
 */
async function recalculateBalances(
  tx: Prisma.TransactionClient,
  warehouseIds: string[],
  materialCodes: string[],
): Promise<number> {
  if (!warehouseIds.length || !materialCodes.length) return 0;

  const rows = await tx.$queryRaw<
    {
      warehouse_id: string;
      material_code: string;
      batch_key: string;
      opening_stock: Prisma.Decimal | null;
      total_in: Prisma.Decimal;
      total_out: Prisma.Decimal;
    }[]
  >`SELECT
      i.warehouse_id AS warehouse_id,
      i.material_code AS material_code,
      i.batch_key AS batch_key,
      COALESCE(i.opening_stock, 0) AS opening_stock,
      COALESCE(SUM(CASE WHEN it.transaction_type = 'IN' THEN it.quantity ELSE 0 END), 0) AS total_in,
      COALESCE(SUM(CASE WHEN it.transaction_type = 'OUT' THEN it.quantity ELSE 0 END), 0) AS total_out
    FROM inventories i
    LEFT JOIN inventory_transactions it
      ON it.warehouse_id = i.warehouse_id
      AND it.material_code = i.material_code
      AND COALESCE(it.batch_id::text, '') = COALESCE(i.batch_id::text, '')
    WHERE i.warehouse_id IN (${Prisma.join(warehouseIds)})
      AND i.material_code IN (${Prisma.join(materialCodes)})
    GROUP BY i.warehouse_id, i.material_code, i.batch_key, i.opening_stock`;

  for (const row of rows) {
    const opening = row.opening_stock ?? new Prisma.Decimal(0);
    const closing = opening.plus(row.total_in).minus(row.total_out);

    await tx.inventory.updateMany({
      where: {
        warehouseId: row.warehouse_id,
        materialCode: row.material_code,
        batchKey: row.batch_key,
      },
      data: {
        totalImported: row.total_in,
        totalExported: row.total_out,
        closingStock: closing,
      },
    });
  }

  return rows.length;
}

/**
 * Hoan tac du lieu nha.
 *
 * Chay trong MOT transaction: neu bat ky buoc nao that bai, khong co gi bi
 * xoa. Day la yeu cau "mot transaction" trong thiet ke muc 10.3.
 */
export async function rollbackImport(
  options: RollbackOptions,
): Promise<RollbackResult> {
  const started = Date.now();
  const { prisma, scope } = options;

  const result = await prisma.$transaction(async (tx) => {
    // 1. Xac dinh cac movement can xoa.
    let targets: { id: string; sourceId: string; warehouseId: string; materialCode: string }[];

    if (scope.kind === 'voucher') {
      if (!isImportSourceId(scope.sourceId)) {
        throw new Error(
          `sourceId "${scope.sourceId}" khong co dinh dang cua cong cu nha du lieu that. `
          + 'Dinh dang mong doi: IN:<ngay>:<so phieu>:<ma kho>, OUT:<...> hoac OPENING_BALANCE:<ngay>:<ma kho>.',
        );
      }
      targets = await tx.inventoryTransaction.findMany({
        where: { sourceId: scope.sourceId },
        select: { id: true, sourceId: true, warehouseId: true, materialCode: true },
      });
      if (!targets.length) {
        throw new Error(`Khong tim thay movement nao voi sourceId "${scope.sourceId}".`);
      }
    } else {
      // Scope "all": chi xoa movement co sourceId theo dung dinh dang cong cu nha.
      const all = await tx.inventoryTransaction.findMany({
        select: { id: true, sourceId: true, warehouseId: true, materialCode: true },
      });
      targets = all.filter((row) => isImportSourceId(row.sourceId));
    }

    if (!targets.length) {
      return {
        deletedTransactions: 0,
        recalculatedBalances: 0,
        affectedSourceIds: [] as string[],
        durationMs: 0,
      };
    }

    // 2. Ghi nho cap (kho, ma vat tu) bi anh huong de tinh lai ton.
    const warehouseIds = [...new Set(targets.map((row) => row.warehouseId))];
    const materialCodes = [...new Set(targets.map((row) => row.materialCode))];

    // 3. Xoa movement.
    const ids = targets.map((row) => row.id);
    const deleted = await tx.inventoryTransaction.deleteMany({ where: { id: { in: ids } } });

    // 4. Tinh lai ton kho cho cac cap da bi anh huong.
    const recalculated = await recalculateBalances(tx, warehouseIds, materialCodes);

    return {
      deletedTransactions: deleted.count,
      recalculatedBalances: recalculated,
      affectedSourceIds: [...new Set(targets.map((row) => row.sourceId))].sort(),
      durationMs: 0,
    };
  });

  result.durationMs = Date.now() - started;
  return result;
}

/**
 * Dem so movement ma cong cu nha da ghi (khong xoa).
 */
export async function countImportMovements(prisma: PrismaClient): Promise<number> {
  const rows = await prisma.inventoryTransaction.findMany({
    select: { sourceId: true },
  });
  return rows.filter((row) => isImportSourceId(row.sourceId)).length;
}
