import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  Prisma,
  type StockTakeDetail,
  type StockTakeNote,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { InventoryCoreService } from '../inventory-core';
import { StocktakeQueryDto } from './stocktake-query.dto';
import {
  authorize,
  fail,
  invalid,
  missing,
  quantity,
  validated,
  write,
} from './validation';
import { CreateStocktakeDto, RecordStocktakeCountsDto } from './stocktake.dto';
import { STOCKTAKE_ADAPTERS, type StocktakeAdapters } from './stocktake.ports';

type Document = StockTakeNote & { details: StockTakeDetail[] };

@Injectable()
export class StocktakeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryCoreService,
    @Optional()
    @Inject(STOCKTAKE_ADAPTERS)
    private readonly adapters?: StocktakeAdapters,
  ) {}

  private configured(): StocktakeAdapters {
    if (!this.adapters)
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'STOCKTAKE_ADAPTERS_UNAVAILABLE',
        message: 'Chưa kết nối adapter nghiệp vụ kiểm kê',
      });
    return this.adapters;
  }

  async create(actor: AuthUser, input: CreateStocktakeDto) {
    authorize(actor, 'stocktake:manage');
    const dto = validated(CreateStocktakeDto, input);
    const adapters = this.configured();
    const keys = dto.lines.map(
      (line) => `${line.materialCode}:${line.batchId ?? ''}`,
    );
    if (new Set(keys).size !== keys.length) invalid();
    // Snapshot all selected balances at one repeatable-read transaction snapshot.
    // stockTakeDate is the business date, NOT a historical balance lookup.
    return write(() =>
      this.prisma.$transaction(
        async (tx) => {
          await adapters.catalog.validateWarehouse(tx, dto.warehouseId);
          const details: Prisma.StockTakeDetailCreateWithoutStockTakeInput[] =
            [];
          for (const line of dto.lines) {
            await adapters.catalog.validateLine(
              tx,
              line.materialCode,
              line.batchId,
            );
            const systemQuantity = new Prisma.Decimal(
              await this.inventory.getBalance(
                { context: tx },
                {
                  warehouseId: dto.warehouseId,
                  materialId: line.materialCode,
                  lotId: line.batchId,
                },
              ),
            );
            details.push({
              material: { connect: { code: line.materialCode } },
              ...(line.batchId
                ? { batch: { connect: { id: line.batchId } } }
                : {}),
              systemQuantity,
              actualQuantity: new Prisma.Decimal(0),
              isCounted: false,
              discrepancyQuantity: null,
            });
          }
          const document = await tx.stockTakeNote.create({
            data: {
              stockTakeNumber: dto.stockTakeNumber,
              warehouseId: dto.warehouseId,
              stockTakePeriod: dto.stockTakePeriod,
              stockTakeDate: new Date(dto.stockTakeDate),
              stockTakerId: actor.id,
              status: 'IN_PROGRESS',
              note: dto.note,
              details: { create: details },
            },
            include: { details: true },
          });
          return this.response(document);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
  }

  async list(actor: AuthUser, input: StocktakeQueryDto) {
    authorize(actor, 'stocktake:manage');
    const { page, pageSize } = validated(StocktakeQueryDto, input);
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.stockTakeNote.count();
        const documents = await tx.stockTakeNote.findMany({
          include: { details: true },
          orderBy: [{ stockTakeDate: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        });
        return {
          total,
          page,
          pageSize,
          items: documents.map((document) => this.response(document)),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(actor: AuthUser, id: string) {
    authorize(actor, 'stocktake:manage');
    const document = await this.prisma.stockTakeNote.findUnique({
      where: { id },
      include: { details: true },
    });
    if (!document) missing('STOCKTAKE_NOT_FOUND');
    return this.response(document);
  }

  async recordCounts(
    actor: AuthUser,
    id: string,
    input: RecordStocktakeCountsDto,
  ) {
    authorize(actor, 'stocktake:manage');
    const dto = validated(RecordStocktakeCountsDto, input);
    this.configured();
    const ids = dto.lines.map((line) => line.detailId);
    if (new Set(ids).size !== ids.length) invalid();
    dto.lines.forEach((line) => quantity(line.actualQuantity, true));
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM stock_take_notes WHERE id = ${id} FOR UPDATE`,
        );
        const document = await tx.stockTakeNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!document) missing('STOCKTAKE_NOT_FOUND');
        if (document.status !== 'IN_PROGRESS')
          fail(
            'STOCKTAKE_NOT_EDITABLE',
            'Đợt kiểm kê không ở trạng thái nhập số liệu',
          );
        const byId = new Map(document.details.map((line) => [line.id, line]));
        // Count once only: recount/amendments require an audit contract not yet supplied.
        for (const line of dto.lines) {
          const before = byId.get(line.detailId);
          if (!before) invalid();
          if (before.isCounted)
            fail(
              'ALREADY_COUNTED',
              'Vật tư đã kiểm đếm; cần quy trình sửa có lưu vết',
            );
        }
        for (const line of dto.lines) {
          await tx.stockTakeDetail.update({
            where: { id: line.detailId },
            data: {
              actualQuantity: quantity(line.actualQuantity, true),
              isCounted: true,
              countedById: actor.id,
              countedAt: new Date(),
              discrepancyReason: line.discrepancyReason?.trim() || null,
              discrepancyQuantity: quantity(line.actualQuantity, true).minus(
                byId.get(line.detailId)!.systemQuantity,
              ),
            },
          });
        }
        const after = await tx.stockTakeNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!after) missing('STOCKTAKE_NOT_FOUND');
        return this.response(after);
      }),
    );
  }

  async submit(actor: AuthUser, id: string) {
    authorize(actor, 'stocktake:manage');
    this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM stock_take_notes WHERE id = ${id} FOR UPDATE`,
        );
        const doc = await tx.stockTakeNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!doc) missing('STOCKTAKE_NOT_FOUND');
        if (doc.status !== 'IN_PROGRESS')
          fail(
            'STOCKTAKE_NOT_EDITABLE',
            'Đợt kiểm kê không còn ở bước nhập liệu',
          );
        if (!doc.details.length || doc.details.some((line) => !line.isCounted))
          fail('STOCKTAKE_INCOMPLETE', 'Cần kiểm đếm toàn bộ vật tư');
        if (
          doc.details.some(
            (line) =>
              !line.actualQuantity.equals(line.systemQuantity) &&
              !line.discrepancyReason?.trim(),
          )
        )
          fail('DISCREPANCY_REASON_REQUIRED', 'Cần lý do cho từng chênh lệch');
        return this.response(
          await tx.stockTakeNote.update({
            where: { id },
            data: { status: 'PENDING_APPROVAL' },
            include: { details: true },
          }),
        );
      }),
    );
  }
  async approve(actor: AuthUser, id: string) {
    authorize(actor, 'stocktake:approve');
    this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM stock_take_notes WHERE id = ${id} FOR UPDATE`,
        );
        const doc = await tx.stockTakeNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!doc) missing('STOCKTAKE_NOT_FOUND');
        if (doc.status !== 'PENDING_APPROVAL')
          fail('STOCKTAKE_NOT_PENDING', 'Đợt kiểm kê chưa gửi duyệt');
        return this.response(
          await tx.stockTakeNote.update({
            where: { id },
            data: {
              status: 'APPROVED',
              approvedById: actor.id,
              approvedAt: new Date(),
            },
            include: { details: true },
          }),
        );
      }),
    );
  }

  private response(document: Document) {
    return {
      id: document.id,
      stockTakeNumber: document.stockTakeNumber,
      warehouseId: document.warehouseId,
      stockTakePeriod: document.stockTakePeriod,
      stockTakeDate: document.stockTakeDate,
      stockTakerId: document.stockTakerId,
      status: document.status,
      approvedById: document.approvedById, approvedAt: document.approvedAt,
      note: document.note,
      lines: document.details.map((line) => ({
        id: line.id,
        materialCode: line.materialCode,
        batchId: line.batchId,
        systemQuantity: line.systemQuantity.toFixed(3),
        isCounted: line.isCounted,
        actualQuantity: line.isCounted ? line.actualQuantity.toFixed(3) : null,
        discrepancyQuantity: line.isCounted
          ? line.actualQuantity.minus(line.systemQuantity).toFixed(3)
          : null,
        discrepancyReason: line.discrepancyReason,
        countedById: line.countedById ?? null,
        countedAt: line.countedAt ?? null,
      })),
    };
  }
}
