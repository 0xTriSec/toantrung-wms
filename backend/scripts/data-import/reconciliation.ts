/**
 * Bao cao doi chieu sau khi import: so sanh ton kho he thong voi bao cao
 * kiem kho 24/09/2026.
 *
 * Tieu chi kiem chung (theo roadmap Pha 3):
 * - So luong phai khop voi nguon.
 * - Ton cuoi ngay 24/09/2026 phai khop bao cao kiem kho.
 * - Ton khong duoc am o bat ky ngay nao.
 * - Chay lai khong ghi them (idempotent).
 */
import { PrismaClient } from '@prisma/client';
import { join } from 'node:path';
import { readStocktake, resolveSourceFiles } from './excel-reader';
import { MappingTable, readMappingTable } from './mapping';

export interface ReconciliationRow {
  warehouseCode: string;
  materialCode: string;
  materialName: string;
  /** Ton cuoi theo bao cao kiem kho. */
  expectedClosing: string;
  /** Ton cuoi do he thong tinh den ngay kiem kho. */
  systemClosing: string;
  /** Chenh lech (he thong - bao cao). */
  difference: string;
  matched: boolean;
}

export interface NegativeStockRow {
  warehouseCode: string;
  materialCode: string;
  /** So duoc am tai ngay canh bao. */
  quantity: string;
  transactionDate: string;
  sourceId: string;
}

export interface ReconciliationReport {
  cutoff: string;
  total: number;
  matched: number;
  mismatched: number;
  missingInSystem: number;
  rows: ReconciliationRow[];
  negativeStock: NegativeStockRow[];
  /** Tong luong am cua tat ca lan canh bao ton am. */
  negativeTotalQuantity: string;
}

/**
 * Tinh ton kho he thong tai mot ngay theo phuong phap so du chay.
 *
 * Ton tai ngay D = tong nhap den D - tong xuat den D.
 * Ton dau da duoc ghi bang movement OPENING_BALANCE ngay 2026-01-01 nen
 * da duoc phan anh trong tong nhap.
 */
async function computeSystemClosing(
  prisma: PrismaClient,
  cutoff: string,
): Promise<Map<string, string>> {
  const balances = await prisma.$queryRaw<
    { warehouse_code: string; material_code: string; balance: string }[]
  >`SELECT
      w.warehouse_code AS warehouse_code,
      it.material_code AS material_code,
      SUM(CASE WHEN it.transaction_type = 'IN' THEN it.quantity ELSE -it.quantity END) AS balance
    FROM inventory_transactions it
    JOIN warehouses w ON w.id = it.warehouse_id
    WHERE it.transaction_date <= ${cutoff}::timestamp
    GROUP BY w.warehouse_code, it.material_code`;

  const map = new Map<string, string>();
  for (const row of balances) {
    map.set(`${row.warehouse_code}|${row.material_code}`, row.balance);
  }
  return map;
}

/**
 * Phat hien ton am: tai moi ngay giao dich, ton cuoi cua vattu phai >= 0.
 *
 * Tinh bang cach sap xep theo ngay va cong don dan (running balance).
 */
async function findNegativeStock(
  prisma: PrismaClient,
): Promise<NegativeStockRow[]> {
  const rows = await prisma.$queryRaw<
    {
      warehouse_code: string;
      material_code: string;
      quantity: string;
      transaction_type: string;
      transaction_date: Date;
      source_id: string;
    }[]
  >`SELECT
      w.warehouse_code AS warehouse_code,
      it.material_code AS material_code,
      it.quantity AS quantity,
      it.transaction_type AS transaction_type,
      it.transaction_date AS transaction_date,
      it.source_id AS source_id
    FROM inventory_transactions it
    JOIN warehouses w ON w.id = it.warehouse_id
    ORDER BY it.transaction_date, it.id`;

  const running = new Map<string, number>();
  const negatives: NegativeStockRow[] = [];

  for (const row of rows) {
    const key = `${row.warehouse_code}|${row.material_code}`;
    const signed = row.transaction_type === 'IN'
      ? Number(row.quantity)
      : -Number(row.quantity);
    const next = (running.get(key) ?? 0) + signed;
    running.set(key, next);

    if (next < 0) {
      negatives.push({
        warehouseCode: row.warehouse_code,
        materialCode: row.material_code,
        quantity: next.toFixed(3),
        transactionDate: row.transaction_date.toISOString().slice(0, 10),
        sourceId: row.source_id,
      });
    }
  }

  return negatives;
}

/**
 * Lap bao cao doi chieu giua he thong va bao cao kiem kho.
 */
export async function buildReconciliationReport(
  prisma: PrismaClient,
  dataDir: string,
  cutoff: string,
  mappingPath?: string,
): Promise<ReconciliationReport> {
  const files = resolveSourceFiles(dataDir);
  const stocktake = readStocktake(join(dataDir, files.stocktake));
  const systemBalances = await computeSystemClosing(prisma, cutoff);

  // Bang anh xa dung de doi ma cua bao cao kiem kho sang ma he thong.
  // Vi du bao cao kiem kho dung ma bien the N_A35_1, he thong dung A35.
  let mapping: MappingTable | null = null;
  if (mappingPath) {
    try {
      mapping = readMappingTable(mappingPath);
    } catch {
      mapping = null;
    }
  }

  const rows: ReconciliationRow[] = [];
  let matched = 0;
  let mismatched = 0;
  let missingInSystem = 0;

  for (const item of stocktake) {
    // Doi ma vat tu cua bao cao kiem kho sang ma he thong (neu co mapping).
    const mappedCode = mapping?.bySourceCode.get(item.materialCode) ?? item.materialCode;
    const key = `${item.warehouseCode}|${mappedCode}`;
    const systemValue = systemBalances.get(key);
    const expected = Number(item.closing);
    const actual = systemValue === undefined ? null : Number(systemValue);

    if (actual === null) {
      missingInSystem += 1;
      rows.push({
        warehouseCode: item.warehouseCode,
        materialCode: item.materialCode,
        materialName: item.materialName,
        expectedClosing: item.closing,
        systemClosing: '(khong co du lieu)',
        difference: `(-${expected.toFixed(3)})`,
        matched: false,
      });
      continue;
    }

    const difference = actual - expected;
    const isMatched = Math.abs(difference) < 0.0005;
    if (isMatched) matched += 1;
    else mismatched += 1;

    rows.push({
      warehouseCode: item.warehouseCode,
      materialCode: item.materialCode,
      materialName: item.materialName,
      expectedClosing: item.closing,
      systemClosing: actual.toFixed(3),
      difference: difference.toFixed(3),
      matched: isMatched,
    });
  }

  const negativeStock = await findNegativeStock(prisma);
  const negativeTotal = negativeStock.reduce(
    (sum, row) => sum + Number(row.quantity),
    0,
  );

  return {
    cutoff,
    total: rows.length,
    matched,
    mismatched,
    missingInSystem,
    rows,
    negativeStock,
    negativeTotalQuantity: negativeTotal.toFixed(3),
  };
}
