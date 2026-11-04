import { ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import {
  InventoryMovement,
  InventoryQuerySource,
  InventoryScope,
  InventorySnapshot,
} from './inventory-query.ports';

/** DB Owner must supply the posting contract; there are no guessed operation codes.
 * INVENTORY_QUERY_POLICY is JSON with these fields. Example TEST mapping:
 * {"directions":{"RECEIPT":"IN","ISSUE":"OUT"},
 *  "stockTypes":{"NORMAL":"MATERIAL","TOOLS":"TOOL","RETURNS":"RECOVERED"},
 *  "timestampStorage":"UTC","postedLedgerOnly":true,"openingEntriesInLedger":true}
 * Only enable after Core guarantees posted-only, complete ledger + opening entries.
 * Reads existing DB Owner tables; never creates tables or updates balances.
 */
export interface InventoryReadPolicy {
  directions: Record<string, 'IN' | 'OUT'>;
  stockTypes: Record<string, InventoryMovement['stockType']>;
  timestampStorage: 'UTC' | 'Asia/Ho_Chi_Minh';
  postedLedgerOnly: true;
  openingEntriesInLedger: true;
}

export function parseInventoryReadPolicy(
  raw: string | undefined,
): InventoryReadPolicy | undefined {
  if (!raw) return undefined;
  let value: InventoryReadPolicy;
  try {
    value = JSON.parse(raw) as InventoryReadPolicy;
  } catch {
    throw new Error('INVENTORY_QUERY_POLICY must be valid JSON');
  }
  const validMap = (map: unknown, allowed: readonly string[]) =>
    map !== null &&
    typeof map === 'object' &&
    !Array.isArray(map) &&
    Object.keys(map).length > 0 &&
    Object.entries(map).every(
      ([key, entry]) =>
        key.length > 0 && typeof entry === 'string' && allowed.includes(entry),
    );
  if (
    !value ||
    !validMap(value.directions, ['IN', 'OUT']) ||
    !validMap(value.stockTypes, ['MATERIAL', 'TOOL', 'RECOVERED']) ||
    !['UTC', 'Asia/Ho_Chi_Minh'].includes(value.timestampStorage) ||
    value.postedLedgerOnly !== true ||
    value.openingEntriesInLedger !== true
  ) {
    throw new Error(
      'INVENTORY_QUERY_POLICY requires direction/warehouse maps, timestampStorage and confirmed posted/opening ledger contracts',
    );
  }
  return value;
}

const unavailable = (code: string, message: string) =>
  new ServiceUnavailableException({ statusCode: 503, code, message });
type LedgerRow = Omit<InventoryMovement, 'direction' | 'stockType'> & {
  warehouseType: string;
};
export const MAX_INVENTORY_SNAPSHOT_ROWS = 50000;

export class PrismaInventoryQuerySource implements InventoryQuerySource {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy?: InventoryReadPolicy,
  ) {}

  async read(
    scope: InventoryScope,
    through: string,
  ): Promise<InventorySnapshot> {
    const policy = this.policy;
    if (!policy)
      throw unavailable(
        'INVENTORY_SOURCE_UNAVAILABLE',
        'Chưa cấu hình contract nguồn kho INVENTORY_QUERY_POLICY',
      );
    const conditions: Prisma.Sql[] = [];
    if (scope.materialCode !== undefined)
      conditions.push(Prisma.sql`t.material_code = ${scope.materialCode}`);
    if (scope.lotCode !== undefined)
      conditions.push(Prisma.sql`b.batch_code = ${scope.lotCode}`);
    if (scope.warehouseCode !== undefined)
      conditions.push(Prisma.sql`w.warehouse_code = ${scope.warehouseCode}`);
    if (scope.projectCode !== undefined)
      conditions.push(Prisma.sql`p.code = ${scope.projectCode}`);
    // Do not filter operation/warehouse types before validation: unknown types must
    // fail explicitly rather than disappearing from totals.
    const where = conditions.length
      ? Prisma.sql`AND ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;
    const openingConditions: Prisma.Sql[] = [];
    if (scope.materialCode !== undefined)
      openingConditions.push(
        Prisma.sql`i.material_code = ${scope.materialCode}`,
      );
    if (scope.lotCode !== undefined)
      openingConditions.push(Prisma.sql`b.batch_code = ${scope.lotCode}`);
    if (scope.warehouseCode !== undefined)
      openingConditions.push(
        Prisma.sql`w.warehouse_code = ${scope.warehouseCode}`,
      );
    const openingWhere = openingConditions.length
      ? Prisma.sql`AND ${Prisma.join(openingConditions, ' AND ')}`
      : Prisma.empty;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          const [{ asOf }] = await tx.$queryRaw<
            { asOf: Date }[]
          >`SELECT transaction_timestamp() AS "asOf"`;
          // inventories.opening_stock has no effective date in the current DB contract.
          // Never invent a date, count it twice, or silently omit opening quantities.
          const openings = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT i.id FROM inventories i
          JOIN warehouses w ON w.id = i.warehouse_id
          LEFT JOIN batches b ON b.id = i.batch_id
          WHERE COALESCE(i.opening_stock, 0) <> 0 ${openingWhere} LIMIT 1`);
          if (openings.length)
            throw unavailable(
              'INVENTORY_OPENING_UNDATED',
              'Số dư khởi tạo chưa được chuyển thành bút toán có ngày trong nguồn chung',
            );
          const rows = await tx.$queryRaw<LedgerRow[]>(Prisma.sql`
          SELECT t.id,
            to_char((t.transaction_date AT TIME ZONE ${policy.timestampStorage}) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "documentDate",
            (row_number() OVER (ORDER BY t.transaction_date, t.id))::text AS sequence,
            COALESCE(r.receipt_number, g.issue_number, mr.return_number, t.id) AS "documentNumber",
            t.transaction_type AS "operationType", t.quantity::text AS quantity,
            t.material_code AS "materialCode", m.name AS "materialName", m.unit,
            b.batch_code AS "lotCode", t.batch_id AS "lotId", w.warehouse_code AS "warehouseCode",
            w.warehouse_type AS "warehouseType", p.code AS "projectCode", s.code AS "partnerCode",
            m.spct_code AS "spctCode", mr.note AS description, 'POSTED'::text AS status,
            t.performed_by_id AS "performedById",
            CASE WHEN t.receipt_id IS NOT NULL THEN 'RECEIPT' WHEN t.issue_id IS NOT NULL THEN 'ISSUE'
              WHEN t.return_id IS NOT NULL THEN 'RETURN' ELSE 'LEDGER' END AS "sourceType",
            COALESCE(t.receipt_id, t.issue_id, t.return_id, t.id) AS "sourceId"
          FROM inventory_transactions t
          JOIN materials m ON m.code = t.material_code
          JOIN warehouses w ON w.id = t.warehouse_id
          LEFT JOIN batches b ON b.id = t.batch_id
          LEFT JOIN project_sites p ON p.id = t.project_id
          LEFT JOIN goods_receipt_notes r ON r.id = t.receipt_id
          LEFT JOIN goods_issue_notes g ON g.id = t.issue_id
          LEFT JOIN material_returns mr ON mr.id = t.return_id
          LEFT JOIN suppliers s ON s.id = r.supplier_id
          WHERE t.transaction_date < ((((${through}::date + 1)::timestamp)
            AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE ${policy.timestampStorage}) ${where}
          ORDER BY t.transaction_date, t.id LIMIT ${MAX_INVENTORY_SNAPSHOT_ROWS + 1}`);
          if (rows.length > MAX_INVENTORY_SNAPSHOT_ROWS)
            throw unavailable(
              'INVENTORY_QUERY_TOO_LARGE',
              'Phạm vi truy vấn quá lớn, cần thu hẹp vật tư hoặc kho',
            );
          const movements = rows
            .map(({ warehouseType, ...row }) => {
              const direction = Object.prototype.hasOwnProperty.call(
                policy.directions,
                row.operationType,
              )
                ? policy.directions[row.operationType]
                : undefined;
              const stockType = Object.prototype.hasOwnProperty.call(
                policy.stockTypes,
                warehouseType,
              )
                ? policy.stockTypes[warehouseType]
                : undefined;
              const quantity = new Prisma.Decimal(row.quantity);
              if (
                !direction ||
                !stockType ||
                !quantity.isFinite() ||
                !quantity.isPositive() ||
                quantity.isZero()
              ) {
                throw unavailable(
                  'INVENTORY_CONTRACT_MISMATCH',
                  'Nguồn kho có loại nghiệp vụ, loại kho hoặc số lượng chưa phù hợp contract',
                );
              }
              return { ...row, direction, stockType };
            })
            .filter(
              (m) =>
                scope.stockType === undefined ||
                m.stockType === scope.stockType,
            );
          return { asOf: asOf.toISOString(), movements };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
          timeout: 15000,
        },
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2010', 'P2021', 'P2022', 'P2028'].includes(error.code)
      ) {
        throw unavailable(
          'INVENTORY_SOURCE_UNAVAILABLE',
          'Schema hoặc nguồn kho chung chưa sẵn sàng',
        );
      }
      throw error;
    }
  }
}
