import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type {
  CreateInboundVoucherDto,
  InboundVoucherResponseDto,
} from './inbound-voucher.dto';
import type { Actor, Transaction } from './inbound-voucher.ports';
import { InboundCatalogAdapter } from './prisma-catalog.adapter';

type ReceiptWithDetails = Prisma.GoodsReceiptNoteGetPayload<{
  include: { details: true };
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
    return this.prisma.$transaction(
      async (tx) => work({ context: tx }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private toResponse(row: ReceiptWithDetails): InboundVoucherResponseDto {
    const receivedDate =
      row.receivedDate instanceof Date
        ? row.receivedDate.toISOString().slice(0, 10)
        : String((row as unknown as { receivedDate: string }).receivedDate);
    const result: InboundVoucherResponseDto = {
      id: row.id,
      warehouseId: row.warehouseId,
      receivedDate,
      supplierId: row.supplierId,
      status: (row.status === 'CONFIRMED' ? 'CONFIRMED' : 'DRAFT') as
        | 'DRAFT'
        | 'CONFIRMED',
      version: (row as unknown as { version: number }).version ?? 1,
      createdBy: row.createdById,
      lines: row.details
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((line) => ({
          materialId: line.materialCode,
          ...(line.batchId ? { lotId: line.batchId } : {}),
          quantity: line.quantity.toFixed(3),
        })),
    };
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
    const confirmedAt = (row as unknown as { confirmedAt: Date | null })
      .confirmedAt;
    if (confirmedAt instanceof Date)
      result.confirmedAt = confirmedAt.toISOString();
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
      );
      details.push({
        materialCode: resolved.materialCode,
        batchId: resolved.batchId,
        quantity: new Prisma.Decimal(line.quantity),
      });
    }
    const created = await client.goodsReceiptNote.create({
      data: {
        warehouseId: header.warehouseId,
        supplierId: header.supplierId,
        projectId: header.projectId,
        receivedDate: new Date(data.receivedDate),
        note: data.note ?? null,
        createdById: actor.userId,
        status: 'DRAFT',
        version: 1,
        details: { create: details },
      } as unknown as Prisma.GoodsReceiptNoteUncheckedCreateInput,
      include: { details: true },
    });
    return this.toResponse(created as unknown as ReceiptWithDetails);
  }

  async get(id: string): Promise<InboundVoucherResponseDto | null> {
    const row = await this.prisma.goodsReceiptNote.findUnique({
      where: { id },
      include: { details: true },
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
      include: { details: true },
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
      include: { details: true },
    });
    if (!row) return null;
    return this.toResponse(row as unknown as ReceiptWithDetails);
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
      );
      details.push({
        materialCode: resolved.materialCode,
        batchId: resolved.batchId,
        quantity: new Prisma.Decimal(line.quantity),
      });
    }
    const updated = await client.goodsReceiptNote.updateMany({
      where: { id, status: 'DRAFT', version },
      data: {
        warehouseId: header.warehouseId,
        supplierId: header.supplierId,
        projectId: header.projectId,
        receivedDate: new Date(data.receivedDate),
        note: data.note ?? null,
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
      include: { details: true },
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
      where: { id, status: 'DRAFT', version },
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
      include: { details: true },
    });
    return this.toResponse(row as unknown as ReceiptWithDetails);
  }

  async audit(
    tx: Transaction,
    event: {
      action: 'CREATE' | 'UPDATE' | 'CONFIRM';
      actor: Actor;
      before: InboundVoucherResponseDto | null;
      after: InboundVoucherResponseDto;
    },
  ): Promise<void> {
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
