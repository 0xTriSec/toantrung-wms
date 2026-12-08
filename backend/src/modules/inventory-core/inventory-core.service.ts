import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { assertQuantityAllowed } from '../../common/quantity-type';
import type {
  InventoryBalanceQuery,
  InventoryPostingInput,
  InventoryPostingLine,
  InventoryPostingPort,
  InventoryTransactionContext,
} from './interfaces/inventory-posting.interface';

type Direction = 'IN' | 'OUT' | 'RETURN';
type ResolvedLine = {
  sourceLineKey: string;
  materialCode: string;
  batchId: string | null;
  batchKey: string;
  projectId: string | null;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};

const ZERO = new Prisma.Decimal(0);
const MAX_QUANTITY = new Prisma.Decimal('999999999999999.999');
const badRequest = (code: string, message: string) => new BadRequestException({ statusCode: 400, code, message });
const notFound = (code: string, message: string) => new NotFoundException({ statusCode: 404, code, message });

@Injectable()
export class InventoryCoreService implements InventoryPostingPort {
  async postInbound(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void> {
    this.validateHeader(input);
    if (!['INBOUND_VOUCHER', 'GOODS_RECEIPT', 'STOCKTAKE_ADJUSTMENT'].includes(input.sourceType)) {
      throw badRequest('INVALID_INVENTORY_SOURCE', 'Nguồn giao dịch không hợp lệ cho nhập kho');
    }
    await this.post(tx, input, 'IN');
  }

  async postOutbound(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void> {
    this.validateHeader(input);
    if (!['OUTBOUND_VOUCHER', 'GOODS_ISSUE', 'STOCKTAKE_ADJUSTMENT'].includes(input.sourceType)) {
      throw badRequest('INVALID_INVENTORY_SOURCE', 'Nguồn giao dịch không hợp lệ cho xuất kho');
    }
    await this.post(tx, input, 'OUT');
  }

  async postReturn(tx: InventoryTransactionContext, input: InventoryPostingInput): Promise<void> {
    this.validateHeader(input);
    if (input.sourceType !== 'MATERIAL_RETURN') {
      throw badRequest('INVALID_INVENTORY_SOURCE', 'Nguồn giao dịch không hợp lệ cho nhập trả hàng');
    }
    await this.post(tx, input, 'RETURN');
  }

  async getBalance(tx: InventoryTransactionContext, query: InventoryBalanceQuery): Promise<string> {
    const client = this.client(tx);
    const warehouse = await this.resolveWarehouse(client, query.warehouseId);
    const material = await this.resolveMaterial(client, query.materialId);
    const batch = await this.resolveBatch(client, query.lotId, material.code);
    const inventory = await client.inventory.findUnique({
      where: {
        warehouseId_materialCode_batchKey: {
          warehouseId: warehouse.id,
          materialCode: material.code,
          batchKey: batch?.id ?? '',
        },
      },
      select: { closingStock: true },
    });
    return (inventory?.closingStock ?? ZERO).toFixed(3);
  }

  async assertAvailable(
    tx: InventoryTransactionContext,
    query: InventoryBalanceQuery & { quantity: string },
  ): Promise<void> {
    const requested = this.quantity(query.quantity);
    const available = new Prisma.Decimal(await this.getBalance(tx, query));
    if (available.lessThan(requested)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
        message: 'Số lượng tồn khả dụng không đủ',
      });
    }
  }

  private async post(tx: InventoryTransactionContext, input: InventoryPostingInput, direction: Direction) {
    const client = this.client(tx);
    this.validateHeader(input);
    const transactionDate = this.date(input.transactionDate);
    const warehouse = await this.resolveWarehouse(client, input.warehouseId);
    const actor = await client.account.findFirst({
      where: { id: input.performedById, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!actor) throw notFound('ACTOR_NOT_FOUND', 'Không tìm thấy tài khoản đang hoạt động để ghi nhận giao dịch');

    const project = input.projectId ? await this.resolveProject(client, input.projectId) : null;
    const lines = await this.resolveLines(client, input.lines, project?.id ?? null);

    // Serialize duplicate requests for the same document inside PostgreSQL.
    const sourceLock = `${input.sourceType}:${input.sourceId}`;
    await client.$executeRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtextextended(${sourceLock}, 0))
    `);

    const existing = await client.inventoryTransaction.findMany({
      where: {
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        // BA 2026-12-06 (V2.13 - fix 409 khi duyệt kiểm kê có CẢ tăng và giảm):
        // chỉ so với bản ghi CÙNG CHIỀU. Một phiếu kiểm kê có thể vừa có
        // dòng tăng (postInbound -> 'IN') vừa có dòng giảm (postOutbound -> 'OUT');
        // cả hai dùng chung (sourceType, sourceId) = id phiếu kiểm kê. Trước đây
        // lần thứ hai nhìn thấy bản ghi của lần đầu -> `samePosting` lệch số
        // dòng -> 409 INVENTORY_SOURCE_ALREADY_POSTED -> KHÔNG DUYỆT ĐƯỢC.
        //
        // An toàn: mỗi dòng chi tiết chỉ có 1 delta nên chỉ thuộc 1 chiều ->
        // `source_line_key` không trùng giữa IN và OUT -> ràng buộc unique
        // (sourceType, sourceId, sourceLineKey) vẫn nguyên vẹn.
        transactionType: direction,
      },
    });
    if (existing.length) {
      const replayMatches = this.samePosting(existing, lines, {
        direction,
        warehouseId: warehouse.id,
        transactionDate,
        performedById: actor.id,
      });
      if (replayMatches) return;
      throw new ConflictException({
        statusCode: 409,
        code: 'INVENTORY_SOURCE_ALREADY_POSTED',
        message: 'Nguồn giao dịch đã được ghi nhận với dữ liệu khác',
      });
    }

    // Link ledger to source vouchers only when the voucher row exists in the
    // same transaction. Synthetic sourceId values used by tests must stay
    // NULL to avoid FK violations (P2003) in CI.
    let receiptId: string | null = null;
    let issueId: string | null = null;
    let returnId: string | null = null;
    if (input.sourceType === 'INBOUND_VOUCHER' || input.sourceType === 'GOODS_RECEIPT') {
      const ref = await client.goodsReceiptNote.findUnique({
        where: { id: input.sourceId },
        select: { id: true },
      });
      if (ref) receiptId = ref.id;
    } else if (input.sourceType === 'OUTBOUND_VOUCHER' || input.sourceType === 'GOODS_ISSUE') {
      const ref = await client.goodsIssueNote.findUnique({
        where: { id: input.sourceId },
        select: { id: true },
      });
      if (ref) issueId = ref.id;
    } else if (input.sourceType === 'MATERIAL_RETURN') {
      const ref = await client.materialReturn.findUnique({
        where: { id: input.sourceId },
        select: { id: true },
      });
      if (ref) returnId = ref.id;
    }
    // STOCKTAKE_ADJUSTMENT: không có receipt/issue/return (bảng stock_take_notes
    // không được FK từ inventory_transactions theo quyết định BA 2026-12-06).
    // Truy vết về phiếu gốc qua sourceType + sourceId.

    await client.inventoryTransaction.createMany({
      data: lines.map((line) => ({
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        sourceLineKey: line.sourceLineKey,
        receiptId,
        issueId,
        returnId,
        transactionType: direction,
        warehouseId: warehouse.id,
        materialCode: line.materialCode,
        batchId: line.batchId,
        projectId: line.projectId,
        quantity: line.quantity,
        // BA 2026-11-22: sổ cái nhập kho ghi đơn giá + thành tiền theo đơn mua.
        unitPrice: line.unitPrice,
        totalAmount: line.totalAmount,
        transactionDate,
        performedById: actor.id,
      })),
    });

    for (const line of [...lines].sort((left, right) =>
      `${warehouse.id}:${left.materialCode}:${left.batchKey}`.localeCompare(`${warehouse.id}:${right.materialCode}:${right.batchKey}`),
    )) {
      await this.applyBalanceDelta(client, warehouse.id, line, direction);
    }
  }

  private client(tx: InventoryTransactionContext): Prisma.TransactionClient {
    if (!tx?.context) throw badRequest('TRANSACTION_REQUIRED', 'Inventory Core phải chạy trong transaction của chứng từ');
    return tx.context;
  }

  private validateHeader(input: InventoryPostingInput): void {
    if (!input || typeof input.sourceType !== 'string' || !input.sourceType.trim()
      || typeof input.sourceId !== 'string' || !input.sourceId.trim()
      || input.sourceId !== input.sourceId.trim() || input.sourceId.length > 100) {
      throw badRequest('INVALID_INVENTORY_SOURCE', 'Thiếu hoặc sai mã nguồn giao dịch');
    }
    if (typeof input.warehouseId !== 'string' || !input.warehouseId.trim() || input.warehouseId !== input.warehouseId.trim()
      || typeof input.performedById !== 'string' || !input.performedById.trim() || input.performedById !== input.performedById.trim()
      || (input.projectId !== undefined && input.projectId !== null
        && (typeof input.projectId !== 'string' || !input.projectId.trim() || input.projectId !== input.projectId.trim()))) {
      throw badRequest('INVALID_INVENTORY_CONTEXT', 'Thiếu kho hoặc người thực hiện');
    }
    if (!Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 500) {
      throw badRequest('INVALID_INVENTORY_LINES', 'Giao dịch phải có từ 1 đến 500 dòng');
    }
  }

  private date(value: string | Date): Date {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const parsed = Date.parse(value);
      if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) {
        throw badRequest('INVALID_TRANSACTION_DATE', 'Ngày giao dịch không hợp lệ');
      }
    }
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) throw badRequest('INVALID_TRANSACTION_DATE', 'Ngày giao dịch không hợp lệ');
    return date;
  }

  private quantity(raw: string): Prisma.Decimal {
    if (typeof raw !== 'string' || !/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(raw)) {
      throw badRequest('INVALID_QUANTITY', 'Số lượng phải là số thập phân dương, tối đa 15 chữ số nguyên và 3 chữ số lẻ');
    }
    const value = new Prisma.Decimal(raw);
    if (!value.isFinite() || value.lessThanOrEqualTo(0) || value.greaterThan(MAX_QUANTITY)) {
      throw badRequest('INVALID_QUANTITY', 'Số lượng phải lớn hơn 0 và nằm trong giới hạn lưu trữ');
    }
    return value;
  }

  private money(raw: string | undefined): Prisma.Decimal {
    if (raw === undefined || raw === null || raw === '') return ZERO;
    if (typeof raw !== 'string' || !/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(raw)) {
      throw badRequest('INVALID_UNIT_PRICE', 'Đơn giá phải là số thập phân không âm, tối đa 16 chữ số nguyên và 2 chữ số lẻ');
    }
    return new Prisma.Decimal(raw);
  }

  private async resolveWarehouse(client: Prisma.TransactionClient, idOrCode: string) {
    const warehouse = await client.warehouse.findFirst({
      where: { OR: [{ id: idOrCode }, { warehouseCode: idOrCode }] },
      select: { id: true },
    });
    if (!warehouse) throw notFound('WAREHOUSE_NOT_FOUND', 'Không tìm thấy kho');
    return warehouse;
  }

  private async resolveMaterial(client: Prisma.TransactionClient, idOrCode: string) {
    const material = await client.material.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }], isActive: true },
      select: { code: true, quantityType: true },
    });
    if (!material) throw notFound('MATERIAL_NOT_FOUND', 'Không tìm thấy vật tư đang hoạt động');
    return material;
  }

  private async resolveBatch(client: Prisma.TransactionClient, idOrCode: string | null | undefined, materialCode: string) {
    if (!idOrCode) return null;
    const batch = await client.batch.findFirst({
      where: {
        materialCode,
        OR: [{ id: idOrCode }, { batchCode: idOrCode }],
      },
      select: { id: true },
    });
    if (!batch) throw badRequest('INVALID_BATCH', 'Lô không tồn tại hoặc không thuộc vật tư đã chọn');
    return batch;
  }

  private async resolveProject(client: Prisma.TransactionClient, idOrCode: string) {
    const project = await client.projectSite.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }], isActive: true },
      select: { id: true },
    });
    if (!project) throw notFound('PROJECT_NOT_FOUND', 'Không tìm thấy công trình đang hoạt động');
    return project;
  }

  private async resolveLines(
    client: Prisma.TransactionClient,
    inputLines: readonly InventoryPostingLine[],
    projectId: string | null,
  ): Promise<ResolvedLine[]> {
    const keys = new Set<string>();
    const result: ResolvedLine[] = [];
    for (const [index, line] of inputLines.entries()) {
      if (!line || typeof line !== 'object') throw badRequest('INVALID_INVENTORY_LINE', 'Dòng giao dịch không hợp lệ');
      if (line.lineKey !== undefined && typeof line.lineKey !== 'string') {
        throw badRequest('INVALID_INVENTORY_LINE', 'Mã dòng nguồn không hợp lệ');
      }
      const sourceLineKey = line.lineKey?.trim() || String(index + 1);
      if (sourceLineKey.length > 100 || keys.has(sourceLineKey)) {
        throw badRequest('INVALID_INVENTORY_LINE_KEY', 'Mã dòng nguồn bị trùng hoặc quá dài');
      }
      keys.add(sourceLineKey);
      if (typeof line.materialId !== 'string' || !line.materialId.trim()) {
        throw badRequest('INVALID_INVENTORY_LINE', 'Thiếu mã vật tư ở một dòng giao dịch');
      }
      if (line.lotId !== undefined && line.lotId !== null
        && (typeof line.lotId !== 'string' || !line.lotId.trim())) {
        throw badRequest('INVALID_INVENTORY_LINE', 'Mã lô không hợp lệ');
      }
      const material = await this.resolveMaterial(client, line.materialId);
      const batch = await this.resolveBatch(client, line.lotId, material.code);
      // H1 (BA 2026-12-06): số lượng phải khớp loại của vật tư — INTEGER thì
      // không được có phần thập phân, DECIMAL thì tối đa 3 chữ số lẻ.
      const quantity = assertQuantityAllowed(line.quantity, material.quantityType, {
        materialCode: material.code,
        lineLabel: sourceLineKey,
      });
      const unitPrice = this.money(line.unitPrice);
      result.push({
        sourceLineKey,
        materialCode: material.code,
        batchId: batch?.id ?? null,
        batchKey: batch?.id ?? '',
        projectId,
        quantity,
        unitPrice,
        totalAmount: quantity.mul(unitPrice),
      });
    }
    return result;
  }

  private samePosting(
    existing: Array<{
      sourceLineKey: string;
      transactionType: string;
      warehouseId: string;
      materialCode: string;
      batchId: string | null;
      projectId: string | null;
      quantity: Prisma.Decimal;
      unitPrice: Prisma.Decimal | null;
      totalAmount: Prisma.Decimal | null;
      transactionDate: Date;
      performedById: string;
    }>,
    lines: ResolvedLine[],
    header: { direction: Direction; warehouseId: string; transactionDate: Date; performedById: string },
  ): boolean {
    if (existing.length !== lines.length) return false;
    const priorByKey = new Map(existing.map((row) => [row.sourceLineKey, row]));
    return lines.every((line) => {
      const prior = priorByKey.get(line.sourceLineKey);
      if (!prior) return false;
      const priorUnit = prior.unitPrice ?? ZERO;
      const priorTotal = prior.totalAmount ?? ZERO;
      return (
        prior.transactionType === header.direction
        && prior.warehouseId === header.warehouseId
        && prior.materialCode === line.materialCode
        && prior.batchId === line.batchId
        && prior.projectId === line.projectId
        && prior.quantity.equals(line.quantity)
        && priorUnit.equals(line.unitPrice)
        && priorTotal.equals(line.totalAmount)
        && prior.transactionDate.getTime() === header.transactionDate.getTime()
        && prior.performedById === header.performedById
      );
    });
  }

  private async applyBalanceDelta(
    client: Prisma.TransactionClient,
    warehouseId: string,
    line: ResolvedLine,
    direction: Direction,
  ): Promise<void> {
    await client.$executeRaw(Prisma.sql`
      INSERT INTO "inventories" (
        "id", "warehouse_id", "material_code", "batch_id", "batch_key",
        "opening_stock", "total_imported", "total_exported", "closing_stock", "updated_at"
      ) VALUES (
        ${randomUUID()}, ${warehouseId}, ${line.materialCode}, ${line.batchId}, ${line.batchKey},
        0, 0, 0, 0, CURRENT_TIMESTAMP
      )
      ON CONFLICT ("warehouse_id", "material_code", "batch_key") DO NOTHING
    `);

    const inboundDelta = direction === 'OUT' ? ZERO : line.quantity;
    const outboundDelta = direction === 'OUT' ? line.quantity : ZERO;
    const closingDelta = direction === 'OUT' ? line.quantity.negated() : line.quantity;
    const enoughStock = direction === 'OUT'
      ? Prisma.sql`AND COALESCE("closing_stock", 0) >= ${line.quantity}`
      : Prisma.empty;
    const changed = await client.$queryRaw<Array<{ closing_stock: Prisma.Decimal }>>(Prisma.sql`
      UPDATE "inventories"
      SET "total_imported" = COALESCE("total_imported", 0) + ${inboundDelta},
          "total_exported" = COALESCE("total_exported", 0) + ${outboundDelta},
          "closing_stock" = COALESCE("closing_stock", 0) + ${closingDelta},
          "updated_at" = CURRENT_TIMESTAMP
      WHERE "warehouse_id" = ${warehouseId}
        AND "material_code" = ${line.materialCode}
        AND "batch_key" = ${line.batchKey}
        ${enoughStock}
      RETURNING "closing_stock"
    `);
    if (changed.length) return;
    if (direction === 'OUT') {
      throw new ConflictException({
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
        message: `Tồn kho không đủ cho vật tư ${line.materialCode}`,
      });
    }
    throw new ConflictException({ statusCode: 409, code: 'INVENTORY_UPDATE_FAILED', message: 'Không thể cập nhật tồn kho' });
  }
}
