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
  /** Explicit approved mappings only; never strip numeric suffixes heuristically. */
  originalCodes?: Record<string, string>;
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
    (value.originalCodes !== undefined &&
      (value.originalCodes === null ||
        typeof value.originalCodes !== 'object' ||
        Array.isArray(value.originalCodes) ||
        Object.keys(value.originalCodes).length === 0 ||
        Object.entries(value.originalCodes).some(
          ([code, original]) =>
            code.length === 0 ||
            code.length > 50 ||
            typeof original !== 'string' ||
            original.length === 0 ||
            original.length > 50 ||
            (Object.prototype.hasOwnProperty.call(
              value.originalCodes,
              original,
            ) &&
              value.originalCodes![original] !== original),
        ))) ||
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
    // BA 2026-11-30: mã vật tư / công trình phải lọc KHÔNG phân biệt hoa
    // thường (`a100` = `A100`). Dùng UPPER() ở cả SQL và defensive filter
    // trong service để không lệch giữa 2 lớp.
    const openingConditions: Prisma.Sql[] = [];
    if (scope.materialGroup !== undefined) {
      conditions.push(Prisma.sql`m.category = ${scope.materialGroup}`);
      openingConditions.push(Prisma.sql`m.category = ${scope.materialGroup}`);
    }
    if (scope.stockType !== undefined) {
      const known = Object.keys(policy.stockTypes);
      const selected = known.filter(
        (type) => policy.stockTypes[type] === scope.stockType,
      );
      // Apply known stock-type scope BEFORE the snapshot limit and opening check.
      // Keep unknown warehouse types visible so contract validation still fails.
      const selectedTypes = selected.length
        ? Prisma.sql`w.warehouse_type IN (${Prisma.join(selected)})`
        : Prisma.sql`FALSE`;
      const stockCondition = Prisma.sql`(${selectedTypes} OR w.warehouse_type NOT IN (${Prisma.join(known)}))`;
      conditions.push(stockCondition);
      openingConditions.push(stockCondition);
    }
    if (scope.materialCode !== undefined)
      conditions.push(
        Prisma.sql`UPPER(t.material_code) = UPPER(${scope.materialCode})`,
      );
    if (scope.lotCode !== undefined)
      conditions.push(Prisma.sql`UPPER(b.batch_code) = UPPER(${scope.lotCode})`);
    if (scope.warehouseCode !== undefined)
      conditions.push(
        Prisma.sql`UPPER(w.warehouse_code) = UPPER(${scope.warehouseCode})`,
      );
    if (scope.projectCode !== undefined)
      conditions.push(
        Prisma.sql`UPPER(p.code) = UPPER(${scope.projectCode})`,
      );
    // Do not filter operation/warehouse types before validation: unknown types must
    // fail explicitly rather than disappearing from totals.
    const where = conditions.length
      ? Prisma.sql`AND ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;
    if (scope.materialCode !== undefined)
      openingConditions.push(
        Prisma.sql`UPPER(i.material_code) = UPPER(${scope.materialCode})`,
      );
    if (scope.lotCode !== undefined)
      openingConditions.push(Prisma.sql`UPPER(b.batch_code) = UPPER(${scope.lotCode})`);
    if (scope.warehouseCode !== undefined)
      openingConditions.push(
        Prisma.sql`UPPER(w.warehouse_code) = UPPER(${scope.warehouseCode})`,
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
          JOIN materials m ON m.code = i.material_code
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
            -- Thứ tự hiển thị: đơn sau phải lên trước. transaction_date chỉ là
            -- ngày nghiệp vụ (received_date DATE -> 00:00:00) nên cùng ngày mà
            -- ORDER BY t.id (UUID ngẫu nhiên) sẽ xếp lộn xộn như ảnh BA báo
            -- (PNK123 mới tạo 12:45 lại nằm dưới PNK2335... tạo hôm qua).
            -- Sửa: tiebreaker bằng giờ ghi sổ thật của phiếu
            -- (nhập: confirmed_at -> created_at; xuất: approved_at -> created_at;
            --  thu hồi: audit_logs.created_at -> mr.return_date),
            -- cuối cùng mới tới t.id để ổn định. sequence giữ thứ tự tăng dần
            -- để thẻ kho/báo cáo tính số dư đúng; journal() reverse lại để
            -- mới nhất lên đầu trang 1.
            --
            -- BUG 2026-11-29 (lần 3): PHIẾU THU HỒI bị xếp lộn xộn vì
            -- bảng material_returns KHÔNG có cột created_at -> COALESCE rơi
            -- thẳng về t.transaction_date (cùng ngày) -> tiebreaker cuối là
            -- t.id (UUID NGẪU NHIÊN) -> phiếu thu hồi TẠO SAU lại nằm
            -- DƯỚI phiếu cũ (BA báo: TH6789 nhập sau nhưng bị xếp dưới TH12345).
            -- Sửa: lấy thời điểm tạo phiếu thu hồi từ bảng audit_logs
            -- (recovery module ghi action 'RECOVERY_RETURN_CREATE', entity_id =
            -- material_returns.id) — đây là mốc thời gian TẠO PHIẾU thật.
            (row_number() OVER (ORDER BY t.transaction_date, COALESCE(r.confirmed_at, r.created_at, g.approved_at, g.created_at, mra.created_at, mr.return_date, t.transaction_date), t.id))::text AS sequence,
            -- BUG 2026-11-23: phiếu nhập cho phép receipt_number NULL (SỐ CT hiện
            -- id rút gọn ở bảng kê). Trước đây COALESCE về t.id (mã bút toán) nên
            -- Nhật ký hiện mã lạ (vd bbeb44d0...) không tra được theo SỐ CT của
            -- phiếu (vd 758624BB = 8 ký tự đầu voucher id, FE dùng
            -- v.id.slice(0,8).toUpperCase()). Sửa: ưu tiên số chứng từ, thiếu thì
            -- dùng đúng 8 ký tự đầu id phiếu viết hoa cho KHỚP 1-1 với bảng kê;
            -- cuối cùng mới dùng t.id để luôn truy vết được về phiếu gốc.
            COALESCE(NULLIF(r.receipt_number, ''), UPPER(LEFT(r.id, 8)), NULLIF(g.issue_number, ''), UPPER(LEFT(g.id, 8)), NULLIF(mr.return_number, ''), UPPER(LEFT(mr.id, 8)), t.id) AS "documentNumber",
            t.transaction_type AS "operationType", t.quantity::text AS quantity,
            t.material_code AS "materialCode", m.name AS "materialName", m.category AS "materialGroup", m.unit,
            b.batch_code AS "lotCode", t.batch_id AS "lotId", w.warehouse_code AS "warehouseCode",
            w.warehouse_type AS "warehouseType", p.code AS "projectCode", s.code AS "partnerCode",
            -- BA 2026-11-30: "Mã SPCT" phải cho biết phiếu Thu hồi về từ
            -- công trình nào và phiếu Xuất cho công trình nào. Nguồn đúng là
            -- project_sites.code (t.project_id), không phải mã SPCT tĩnh của
            -- catalog materials.spct_code (thường rỗng). Giữ nguyên field
            -- spctCode nên KHÔNG đổi API contract; chỉ đổi nguồn dữ liệu.
            COALESCE(NULLIF(m.spct_code, ''), p.code) AS "spctCode", mr.note AS description, 'POSTED'::text AS status, CASE WHEN t.receipt_id IS NOT NULL THEN r.status WHEN t.issue_id IS NOT NULL THEN g.status WHEN t.return_id IS NOT NULL THEN mr.status ELSE NULL END AS "sourceStatus", r.confirmed_by_id AS "sourceConfirmedBy",
            t.performed_by_id AS "performedById", recovery_project.code AS "recoveryProjectCode",
            CASE WHEN t.return_id IS NOT NULL THEN (
              SELECT CASE WHEN count(*) = 1 THEN max(rd.material_condition) ELSE NULL END
              FROM material_return_details rd
              WHERE rd.return_id = t.return_id AND rd.material_code = t.material_code
                AND rd.batch_id IS NOT DISTINCT FROM t.batch_id
            ) END AS "recoveryCondition",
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
          -- Thời điểm TẠO phiếu thu hồi (mốc thứ tự hiển thị đúng).
          -- Bảng material_returns không có cột created_at -> lấy từ bảng
          -- audit_logs mà module recovery ghi kèm (action RECOVERY_RETURN_CREATE).
          -- LEFT JOIN LATERAL + LIMIT 1 để không nhân bản dòng khi nhiều audit.
          LEFT JOIN LATERAL (
            SELECT a.created_at FROM audit_logs a
            WHERE a.entity = 'recovery-return' AND a.entity_id = mr.id
            ORDER BY a.created_at ASC LIMIT 1
          ) mra ON TRUE
          LEFT JOIN project_sites recovery_project ON recovery_project.id = mr.project_id
          LEFT JOIN suppliers s ON s.id = r.supplier_id
          WHERE t.transaction_date < ((((${through}::date + 1)::timestamp)
            AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE ${policy.timestampStorage}) ${where}
          ORDER BY t.transaction_date, COALESCE(r.confirmed_at, r.created_at, g.approved_at, g.created_at, mra.created_at, mr.return_date, t.transaction_date), t.id LIMIT ${MAX_INVENTORY_SNAPSHOT_ROWS + 1}`);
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
              return {
                ...row,
                direction,
                stockType,
                originalCode:
                  policy.originalCodes === undefined
                    ? undefined
                    : Object.prototype.hasOwnProperty.call(
                          policy.originalCodes,
                          row.materialCode,
                        )
                      ? policy.originalCodes[row.materialCode]
                      : row.materialCode,
              };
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
