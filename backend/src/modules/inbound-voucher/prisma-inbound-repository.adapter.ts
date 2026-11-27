import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../common/prisma.service';
import type {
  CreateInboundVoucherDto,
  InboundReceiptType,
  InboundVoucherResponseDto,
} from './inbound-voucher.dto';
import type { Actor, Transaction } from './inbound-voucher.ports';
import { normalizeInboundStatus } from './inbound-voucher.status';
import { InboundCatalogAdapter } from './prisma-catalog.adapter';

type ReceiptWithDetails = Prisma.GoodsReceiptNoteGetPayload<{
  include: {
    warehouse: true;
    supplier: true;
    details: { include: { material: true; batch: true } };
    createdBy: { select: { username: true; fullName: true } };
    confirmedBy: { select: { username: true; fullName: true } };
  };
}>;

/**
 * Repository thật cho phiếu nhập trên GoodsReceiptNote/GoodsReceiptDetail.
 * Chạy trong đúng transaction của chứng từ, khóa dòng FOR UPDATE khi sửa/xác nhận.
 * BA: DRAFT -> CONFIRMED, xác nhận mới ghi tăng tồn (qua Inventory Core ở domain service).
 */
@Injectable()
export class PrismaInboundRepositoryAdapter {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: InboundCatalogAdapter,
  ) {}

  private client(tx: Transaction): Prisma.TransactionClient {
    if (!tx?.context) throw new ConflictException('Thiếu transaction chứng từ');
    return tx.context;
  }

  async transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(
        async (tx) => work({ context: tx }),
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch (error) {
      // FOR UPDATE can surface PostgreSQL serialization conflicts as raw-query errors.
      if (error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === 'P2010' && error.meta?.code === '40001') {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRANSACTION_CONFLICT',
          message: 'Giao dịch xung đột, vui lòng tải lại phiếu và thử lại',
        });
      }
      throw error;
    }
  }

  private toResponse(row: ReceiptWithDetails): InboundVoucherResponseDto {
    const created = row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : String((row as unknown as { createdAt: string }).createdAt);
    const receivedDate =
      row.receivedDate instanceof Date
        ? row.receivedDate.toISOString().slice(0, 10)
        : String((row as unknown as { receivedDate: string }).receivedDate);
    const warehouse = (row as unknown as { warehouse?: { warehouseCode?: string; warehouseName?: string } }).warehouse;
    const supplier = (row as unknown as { supplier?: { code?: string; name?: string } }).supplier;
    const creator = (row as unknown as { createdBy?: { username?: string; fullName?: string } | null }).createdBy;
    const confirmer = (row as unknown as { confirmedBy?: { username?: string; fullName?: string } | null }).confirmedBy;
    const result: InboundVoucherResponseDto = {
      id: row.id,
      ...(row.receiptType ? { receiptType: row.receiptType as InboundReceiptType } : {}),
      warehouseId: warehouse?.warehouseCode ?? row.warehouseId,
      receivedDate,
      supplierId: supplier?.code ?? row.supplierId,
      status: normalizeInboundStatus(row.status),
      version: (row as unknown as { version: number }).version ?? 1,
      createdBy: row.createdById,
      ...(creator?.fullName || creator?.username ? { createdByName: creator?.fullName || creator?.username } : {}),
      ...(created ? { createdAt: created } : {}),
      lines: row.details
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((line) => {
          const material = (line as unknown as { material?: { name?: string; unit?: string } }).material;
          const batch = (line as unknown as { batch?: { batchCode?: string | null } }).batch;
          const unitPrice =
            (line as unknown as { unitPrice?: unknown }).unitPrice instanceof Prisma.Decimal
              ? ((line as unknown as { unitPrice: Prisma.Decimal }).unitPrice.toFixed(2))
              : undefined;
          return {
            materialId: line.materialCode,
            ...(material?.name ? { materialName: material.name } : {}),
            ...(material?.unit ? { unit: material.unit } : {}),
            ...(line.batchId ? { lotId: line.batchId } : {}),
            ...(batch?.batchCode ? { lotCode: batch.batchCode } : {}),
            ...(unitPrice !== undefined ? { unitPrice } : {}),
            quantity: line.quantity.toFixed(3),
          };
        }),
    };
    if (warehouse?.warehouseCode) result.warehouseCode = warehouse.warehouseCode;
    if (warehouse?.warehouseName) result.warehouseName = warehouse.warehouseName;
    if (supplier?.code) result.supplierCode = supplier.code;
    if (supplier?.name) result.supplierName = supplier.name;
    const receiptNumber = (row as unknown as { receiptNumber: string | null }).receiptNumber;
    if (receiptNumber) result.receiptNumber = receiptNumber;
    const projectId = (row as unknown as { projectId: string | null })
      .projectId;
    if (projectId) result.projectId = projectId;
    const note = (row as unknown as { note: string | null }).note;
    if (note) result.note = note;
    const confirmedById = (row as unknown as { confirmedById: string | null })
      .confirmedById;
    if (confirmedById) result.confirmedBy = confirmedById;
    if (confirmer?.fullName || confirmer?.username) result.confirmedByName = confirmer?.fullName || confirmer?.username;
    const confirmedAt = (row as unknown as { confirmedAt: Date | null })
      .confirmedAt;
    if (confirmedAt instanceof Date)
      result.confirmedAt = confirmedAt.toISOString();
    const cancelReason = (row as unknown as { cancelReason: string | null })
      .cancelReason;
    if (cancelReason) result.cancelReason = cancelReason;
    return result;
  }

  private async resolveHeader(
    tx: Prisma.TransactionClient,
    data: CreateInboundVoucherDto,
  ) {
    const warehouseId = await this.catalog.validateWarehouse(
      { context: tx },
      data.warehouseId,
    );
    const supplierId = await this.catalog.validateSupplier(
      { context: tx },
      data.supplierId,
    );
    const projectId = data.projectId
      ? await this.catalog.validateProject(
          { context: tx },
          data.projectId,
        )
      : null;
    return { warehouseId, supplierId, projectId };
  }

  async create(
    tx: Transaction,
    data: CreateInboundVoucherDto,
    actor: Actor,
  ): Promise<InboundVoucherResponseDto> {
    const client = this.client(tx);
    const header = await this.resolveHeader(client, data);
    const details = [];
    for (const line of data.lines) {
      const resolved = await this.catalog.validateLine(
        tx,
        line.materialId,
        line.lotId,
        line.quantity,
        header.supplierId,
      );
      // Đơn mua (BA 2026-11-22): lưu đơn giá để tính thành tiền + tổng tiền.
      const unitPrice = line.unitPrice?.trim()
        ? new Prisma.Decimal(line.unitPrice.trim())
        : new Prisma.Decimal(0);
      const lineTotal = unitPrice.mul(new Prisma.Decimal(line.quantity));
      details.push({
        materialCode: resolved.materialCode,
        batchId: resolved.batchId,
        quantity: new Prisma.Decimal(line.quantity),
        unitPrice,
        lineTotal,
      });
    }
    const created = await client.goodsReceiptNote.create({
      data: {
        ...(data.receiptNumber?.trim()
          ? { receiptNumber: data.receiptNumber.trim().toUpperCase() }
          : {}),
        warehouseId: header.warehouseId,
        supplierId: header.supplierId,
        projectId: header.projectId,
        receivedDate: new Date(data.receivedDate),
        note: data.note ?? null,
        createdById: actor.userId,
        status: 'DRAFT',
        receiptType: data.receiptType ?? null,
        version: 1,
        details: { create: details },
      } as unknown as Prisma.GoodsReceiptNoteUncheckedCreateInput,
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    return this.toResponse(created as unknown as ReceiptWithDetails);
  }

  async get(id: string): Promise<InboundVoucherResponseDto | null> {
    const row = await this.prisma.goodsReceiptNote.findUnique({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    if (!row) return null;
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  async list(query: {
    page: number;
    pageSize: number;
  }): Promise<{
    items: InboundVoucherResponseDto[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const total = await this.prisma.goodsReceiptNote.count();
    const rows = await this.prisma.goodsReceiptNote.findMany({
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return {
      items: rows.map((row) =>
        this.toResponse(row as unknown as ReceiptWithDetails),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async lock(
    tx: Transaction,
    id: string,
  ): Promise<InboundVoucherResponseDto | null> {
    const client = this.client(tx);
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM goods_receipt_notes WHERE id = ${id} FOR UPDATE`,
    );
    const row = await client.goodsReceiptNote.findUnique({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    if (!row) return null;
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  async hasPostings(tx: Transaction, id: string): Promise<boolean> {
    const client = this.client(tx);
    const posted = await client.inventoryTransaction.count({
      where: {
        OR: [
          { sourceType: 'INBOUND_VOUCHER', sourceId: id },
          { receiptId: id },
        ],
      },
    });
    return posted > 0;
  }

  async replace(
    tx: Transaction,
    id: string,
    version: number,
    data: CreateInboundVoucherDto,
  ): Promise<InboundVoucherResponseDto> {
    const client = this.client(tx);
    const header = await this.resolveHeader(client, data);
    const details = [];
    for (const line of data.lines) {
      const resolved = await this.catalog.validateLine(
        tx,
        line.materialId,
        line.lotId,
        line.quantity,
        header.supplierId,
      );
      // Đơn mua (BA 2026-11-22): giữ đơn giá khi sửa DRAFT.
      const unitPrice = line.unitPrice?.trim()
        ? new Prisma.Decimal(line.unitPrice.trim())
        : new Prisma.Decimal(0);
      const lineTotal = unitPrice.mul(new Prisma.Decimal(line.quantity));
      details.push({
        materialCode: resolved.materialCode,
        batchId: resolved.batchId,
        quantity: new Prisma.Decimal(line.quantity),
        unitPrice,
        lineTotal,
      });
    }
    const updated = await client.goodsReceiptNote.updateMany({
      // DB thật còn tồn PENDING (default migration) — coi như DRAFT.
      where: { id, status: { in: ['DRAFT', 'PENDING'] }, version },
      data: {
        ...(data.receiptNumber?.trim()
          ? { receiptNumber: data.receiptNumber.trim().toUpperCase() }
          : { receiptNumber: null }),
        warehouseId: header.warehouseId,
        supplierId: header.supplierId,
        projectId: header.projectId,
        receivedDate: new Date(data.receivedDate),
        note: data.note ?? null,
        // Client cũ chưa gửi loại nhập: giữ dữ liệu đã lưu thay vì xóa.
        ...(data.receiptType !== undefined ? { receiptType: data.receiptType } : {}),
        version: version + 1,
      } as unknown as Prisma.GoodsReceiptNoteUncheckedUpdateInput,
    });
    if (!updated.count) {
      throw new ConflictException(
        'Phiếu đã xác nhận hoặc đã thay đổi, vui lòng tải lại',
      );
    }
    await client.goodsReceiptDetail.deleteMany({ where: { receiptId: id } });
    for (const detail of details) {
      await client.goodsReceiptDetail.create({
        data: { receiptId: id, ...detail },
      });
    }
    const row = await client.goodsReceiptNote.findUniqueOrThrow({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  /**
   * Chuyển trạng thái vòng đời (DRAFT -> ORDERED -> DELIVERING -> CONFIRMED).
   * Chỉ đổi trạng thái, KHÔNG ghi tồn: việc ghi tồn do service gọi postInbound
   * khi chuyển sang CONFIRMED. fromStatuses là tập trạng thái nguồn hợp lệ
   * (service đã kiểm tra luật chuyển trạng thái trước khi gọi).
   */
  async markStatus(
    tx: Transaction,
    id: string,
    version: number,
    fromStatuses: string[],
    toStatus: string,
  ): Promise<InboundVoucherResponseDto> {
    const client = this.client(tx);
    const updated = await client.goodsReceiptNote.updateMany({
      where: { id, status: { in: fromStatuses }, version },
      data: {
        status: toStatus,
        version: version + 1,
      } as unknown as Prisma.GoodsReceiptNoteUncheckedUpdateInput,
    });
    if (!updated.count) {
      throw new ConflictException(
        'Phiếu đã thay đổi trạng thái, vui lòng tải lại',
      );
    }
    const row = await client.goodsReceiptNote.findUniqueOrThrow({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  async markConfirmed(
    tx: Transaction,
    id: string,
    version: number,
    actor: Actor,
  ): Promise<InboundVoucherResponseDto> {
    const client = this.client(tx);
    const updated = await client.goodsReceiptNote.updateMany({
      // Nhập kho thành công chỉ xảy ra từ DRAFT (luồng cũ) hoặc DELIVERING
      // (vòng đời mới: NCC giao hàng -> kho kiểm tra -> nhập kho thành công).
      // PENDING là giá trị legacy của migration cũ - coi như DRAFT.
      where: {
        id,
        status: { in: ['DRAFT', 'PENDING', 'DELIVERING'] },
        version,
      },
      data: {
        status: 'CONFIRMED',
        version: version + 1,
        confirmedById: actor.userId,
        confirmedAt: new Date(),
      } as unknown as Prisma.GoodsReceiptNoteUncheckedUpdateInput,
    });
    if (!updated.count) {
      throw new ConflictException(
        'Phiếu đã xác nhận hoặc đã thay đổi, vui lòng tải lại',
      );
    }
    const row = await client.goodsReceiptNote.findUniqueOrThrow({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  async markCancelled(
    tx: Transaction,
    id: string,
    version: number,
    cancelReason: string,
  ): Promise<InboundVoucherResponseDto> {
    const client = this.client(tx);
    // Hủy được cả DRAFT và CONFIRMED (CONFIRMED chỉ KTT journal:cancel,
    // service đã kiểm tra; tồn kho được đảo bằng bút toán REVERSE_IN
    // trước khi gọi hàm này nên ở đây chỉ đổi trạng thái).
    const updated = await client.goodsReceiptNote.updateMany({
      // Hủy được ở mọi trạng thái chưa ghi sổ (DRAFT/ORDERED/DELIVERING) và
      // CONFIRMED (CONFIRMED chỉ KTT journal:cancel, service đã kiểm tra;
      // tồn kho được đảo bằng bút toán REVERSE_IN trước khi gọi hàm này).
      // PENDING là giá trị legacy của migration cũ - coi như DRAFT.
      where: {
        id,
        status: {
          in: ['DRAFT', 'PENDING', 'ORDERED', 'DELIVERING', 'CONFIRMED'],
        },
        version,
      },
      data: {
        status: 'CANCELLED',
        version: version + 1,
        cancelReason,
      } as unknown as Prisma.GoodsReceiptNoteUncheckedUpdateInput,
    });
    if (!updated.count) {
      throw new ConflictException(
        'Phiếu đã xác nhận hoặc đã thay đổi, vui lòng tải lại',
      );
    }
    const row = await client.goodsReceiptNote.findUniqueOrThrow({
      where: { id },
      include: {
        warehouse: true,
        supplier: true,
        details: { include: { material: true, batch: true } },
        createdBy: { select: { username: true, fullName: true } },
        confirmedBy: { select: { username: true, fullName: true } },
      },
    });
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  /**
   * Đảo tồn cho phiếu CONFIRMED bị hủy (hủy mua / hủy hợp tác sau ghi sổ).
   * Mỗi bút toán IN gốc của phiếu được đảo bằng một bút toán REVERSE_IN
   * cùng kho/vật tư/lô/dự án/số lượng (sourceLineKey `REVERSAL-<key>` để
   * không đụng unique (sourceType, sourceId, sourceLineKey)).
   * INVENTORY_QUERY_POLICY ánh xạ REVERSE_IN -> OUT nên nhật ký nhập – xuất,
   * thẻ kho, báo cáo tồn tự hiện dòng đảo và trừ tồn đúng.
   * Hết tồn để đảo (đã xuất đi nơi khác) thì ném 409 INSUFFICIENT_STOCK,
   * không đổi trạng thái phiếu.
   */
  async reverseConfirmedPostings(
    tx: Transaction,
    id: string,
    actorId: string,
  ): Promise<void> {
    const client = this.client(tx);
    const originals = await client.inventoryTransaction.findMany({
      where: {
        OR: [
          { sourceType: 'INBOUND_VOUCHER', sourceId: id },
          { receiptId: id },
        ],
      },
      orderBy: { sourceLineKey: 'asc' },
    });
    // Phiếu CONFIRMED nhưng chưa có bút toán (dữ liệu cũ / ghi sổ lỗi):
    // cho hủy trạng thái, không cần đảo tồn.
    if (!originals.length) return;
    // Chỉ đảo các bút toán IN gốc của phiếu; các loại khác (nếu có do
    // dữ liệu lệch) giữ nguyên để không ảnh hưởng sổ cái ngoài phạm vi.
    const inboundOnly = originals.filter(
      (row) => row.transactionType === 'IN',
    );
    const expectedReversals = new Set(inboundOnly.map((row) =>
      JSON.stringify([row.sourceType, row.sourceId, `REVERSAL-${row.sourceLineKey}`.slice(0, 100)]),
    ));
    if (originals.some((row) => row.transactionType === 'REVERSE_IN'
      && !expectedReversals.has(JSON.stringify([row.sourceType, row.sourceId, row.sourceLineKey])))) {
      throw new ConflictException({
        statusCode: 409,
        code: 'INBOUND_REVERSAL_MISMATCH',
        message: 'Bút toán đảo không có dòng nhập gốc tương ứng, cần đối chiếu dữ liệu nguồn',
      });
    }
    if (!inboundOnly.length) return;
    const now = new Date();
    for (const src of inboundOnly) {
      const reversalKey = `REVERSAL-${src.sourceLineKey}`.slice(0, 100);
      const existed = await client.inventoryTransaction.findUnique({
        where: {
          sourceType_sourceId_sourceLineKey: {
            sourceType: src.sourceType,
            sourceId: src.sourceId,
            sourceLineKey: reversalKey,
          },
        },
        select: {
          transactionType: true, warehouseId: true, materialCode: true,
          batchId: true, projectId: true, quantity: true, receiptId: true,
          issueId: true, returnId: true,
        },
      });
      if (existed) {
        if (existed.transactionType !== 'REVERSE_IN'
          || existed.warehouseId !== src.warehouseId
          || existed.materialCode !== src.materialCode
          || existed.batchId !== src.batchId
          || existed.projectId !== src.projectId
          || !existed.quantity.equals(src.quantity)
          || existed.receiptId !== (src.receiptId ?? id)
          || existed.issueId !== null || existed.returnId !== null) {
          throw new ConflictException({
            statusCode: 409,
            code: 'INBOUND_REVERSAL_MISMATCH',
            message: 'Bút toán đảo không khớp giao dịch nhập gốc, cần đối chiếu dữ liệu nguồn',
          });
        }
        // A valid reversal covers only this source line, not the whole receipt.
        continue;
      }
      await client.inventoryTransaction.create({
        data: {
          sourceType: src.sourceType,
          sourceId: src.sourceId,
          sourceLineKey: reversalKey,
          receiptId: src.receiptId ?? id,
          issueId: null,
          returnId: null,
          transactionType: 'REVERSE_IN',
          warehouseId: src.warehouseId,
          materialCode: src.materialCode,
          batchId: src.batchId,
          projectId: src.projectId,
          quantity: src.quantity,
          unitPrice: src.unitPrice ?? new Prisma.Decimal(0),
          totalAmount: new Prisma.Decimal(0),
          transactionDate: now,
          performedById: actorId,
        },
      });
      const batchKey = src.batchId ?? '';
      await client.$executeRaw(Prisma.sql`
        INSERT INTO "inventories" (
          "id", "warehouse_id", "material_code", "batch_id", "batch_key",
          "opening_stock", "total_imported", "total_exported", "closing_stock", "updated_at"
        ) VALUES (
          ${randomUUID()}, ${src.warehouseId}, ${src.materialCode}, ${src.batchId}, ${batchKey},
          0, 0, 0, 0, CURRENT_TIMESTAMP
        )
        ON CONFLICT ("warehouse_id", "material_code", "batch_key") DO NOTHING
      `);
      const changed = await client.$queryRaw<Array<{ closing_stock: Prisma.Decimal }>>(Prisma.sql`
        UPDATE "inventories"
        SET "total_exported" = COALESCE("total_exported", 0) + ${src.quantity},
            "closing_stock" = COALESCE("closing_stock", 0) - ${src.quantity},
            "updated_at" = CURRENT_TIMESTAMP
        WHERE "warehouse_id" = ${src.warehouseId}
          AND "material_code" = ${src.materialCode}
          AND "batch_key" = ${batchKey}
          AND COALESCE("closing_stock", 0) >= ${src.quantity}
        RETURNING "closing_stock"
      `);
      if (!changed.length) {
        throw new ConflictException({
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          message: `Tồn kho không đủ để hủy phiếu (vật tư ${src.materialCode} đã xuất đi nơi khác)`,
        });
      }
    }
  }

  async audit(
    tx: Transaction,
    event: {
      action: 'CREATE' | 'UPDATE' | 'CONFIRM' | 'CANCEL';
      actor: Actor;
      before: InboundVoucherResponseDto | null;
      after: InboundVoucherResponseDto;
    },
  ): Promise<void> {
    // Audit belongs to the voucher transaction: SQL failures must propagate.
    // Swallowing an error can let COMMIT roll back while the service returns success.
    const client = this.client(tx);
    const detail = JSON.parse(
      JSON.stringify({ before: event.before, after: event.after }),
    ) as Prisma.InputJsonValue;
    await client.auditLog.create({
      data: {
        actorId: event.actor.userId,
        action: `INBOUND_${event.action}`,
        entity: 'inbound-voucher',
        entityId: event.after.id,
        detail,
      },
    });
  }
}
