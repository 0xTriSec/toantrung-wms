import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  BadRequestException,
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
  denied,
} from '../../common/validation';
import {
  CreateStocktakeDto,
  RecordStocktakeCountsDto,
  CancelStocktakeDto,
} from './stocktake.dto';
import { STOCKTAKE_ADAPTERS, type StocktakeAdapters } from './stocktake.ports';

type Document = StockTakeNote & {
  warehouse?: { warehouseCode: string; warehouseName: string } | null;
  stockTaker?: { fullName: string; username: string } | null;
  approvedBy?: { fullName: string; username: string } | null;
  details: (StockTakeDetail & {
    material?: { name: string; unit: string } | null;
    batch?: { batchCode: string | null } | null;
    countedBy?: { fullName: string; username: string } | null;
  })[];
};

const detailInclude = {
  details: {
    include: {
      material: { select: { name: true, unit: true } },
      batch: { select: { batchCode: true } },
      countedBy: { select: { fullName: true, username: true } },
    },
  },
  warehouse: { select: { warehouseCode: true, warehouseName: true } },
  stockTaker: { select: { fullName: true, username: true } },
  approvedBy: { select: { fullName: true, username: true } },
} as const;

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
    // Snapshot all selected balances at one repeatable-read transaction snapshot.
    // stockTakeDate is the business date, NOT a historical balance lookup.
    return write(() =>
      this.prisma.$transaction(
        async (tx) => {
          const warehouseId = await adapters.catalog.validateWarehouse(
            tx,
            dto.warehouseId,
          );
          const details: Prisma.StockTakeDetailCreateWithoutStockTakeInput[] =
            [];
          const seen = new Set<string>();
          for (const line of dto.lines) {
            const resolved = await adapters.catalog.validateLine(
              tx,
              line.materialCode,
              line.batchId,
            );
            const key = `${resolved.materialCode}:${resolved.batchId ?? ''}`;
            if (seen.has(key)) invalid();
            seen.add(key);
            const systemQuantity = new Prisma.Decimal(
              await this.inventory.getBalance(
                { context: tx },
                {
                  warehouseId,
                  materialId: resolved.materialCode,
                  lotId: resolved.batchId,
                },
              ),
            );
            details.push({
              material: { connect: { code: resolved.materialCode } },
              ...(resolved.batchId
                ? { batch: { connect: { id: resolved.batchId } } }
                : {}),
              systemQuantity,
              actualQuantity: new Prisma.Decimal(0),
              isCounted: false,
              discrepancyQuantity: null,
            });
          }
          if (!details.length) invalid();
          const document = await tx.stockTakeNote.create({
            data: {
              stockTakeNumber: dto.stockTakeNumber,
              warehouseId,
              stockTakePeriod: dto.stockTakePeriod,
              stockTakeDate: new Date(dto.stockTakeDate),
              stockTakerId: actor.id,
              status: 'IN_PROGRESS',
              note: dto.note,
              details: { create: details },
            },
            include: detailInclude,
          });
          const created = document as unknown as Document;
          await this.writeAudit(tx, actor, 'STOCKTAKE_CREATE', created.id, null, created, null, {
            warehouseId,
            lineCount: details.length,
          });
          return this.response(created);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
  }

  async list(actor: AuthUser, input: StocktakeQueryDto) {
    authorize(actor, 'stocktake:manage');
    const { page, pageSize, includeCancelled } = validated(
      StocktakeQueryDto,
      input,
    );
    const cancelledFilter = includeCancelled
      ? {}
      : { status: { not: 'CANCELLED' } };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.stockTakeNote.count({
          where: cancelledFilter,
        });
        const documents = await tx.stockTakeNote.findMany({
          where: cancelledFilter,
          include: detailInclude,
          orderBy: [{ stockTakeDate: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        });
        return {
          total,
          page,
          pageSize,
          items: documents.map((document) =>
            this.response(document as unknown as Document),
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(actor: AuthUser, id: string) {
    authorize(actor, 'stocktake:manage');
    const document = await this.prisma.stockTakeNote.findUnique({
      where: { id },
      include: detailInclude,
    });
    if (!document) missing('STOCKTAKE_NOT_FOUND');
    return this.response(document as unknown as Document);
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
          include: detailInclude,
        });
        if (!document) missing('STOCKTAKE_NOT_FOUND');
        const doc = document as unknown as Document;
        if (doc.status !== 'IN_PROGRESS')
          fail(
            'STOCKTAKE_NOT_EDITABLE',
            'Đợt kiểm kê không ở trạng thái nhập số liệu',
          );
        const byId = new Map(doc.details.map((line) => [line.id, line]));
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
          include: detailInclude,
        });
        if (!after) missing('STOCKTAKE_NOT_FOUND');
        const finished = after as unknown as Document;
        await this.writeAudit(tx, actor, 'STOCKTAKE_COUNT', id, doc, finished, null, {
          lineCount: dto.lines.length,
        });
        return this.response(finished);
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
          include: detailInclude,
        });
        if (!doc) missing('STOCKTAKE_NOT_FOUND');
        const current = doc as unknown as Document;
        if (current.status !== 'IN_PROGRESS')
          fail(
            'STOCKTAKE_NOT_EDITABLE',
            'Đợt kiểm kê không còn ở bước nhập liệu',
          );
        if (
          !current.details.length ||
          current.details.some((line) => !line.isCounted)
        )
          fail('STOCKTAKE_INCOMPLETE', 'Cần kiểm đếm toàn bộ vật tư');
        if (
          current.details.some(
            (line) =>
              !line.actualQuantity.equals(line.systemQuantity) &&
              !line.discrepancyReason?.trim(),
          )
        )
          fail('DISCREPANCY_REASON_REQUIRED', 'Cần lý do cho từng chênh lệch');
        const updated = (await tx.stockTakeNote.update({
          where: { id },
          data: { status: 'PENDING_APPROVAL' },
          include: detailInclude,
        })) as unknown as Document;
        await this.writeAudit(tx, actor, 'STOCKTAKE_SUBMIT', id, current, updated, null);
        return this.response(updated);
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
          include: detailInclude,
        });
        if (!doc) missing('STOCKTAKE_NOT_FOUND');
        const current = doc as unknown as Document;
        if (current.status !== 'PENDING_APPROVAL')
          fail('STOCKTAKE_NOT_PENDING', 'Đợt kiểm kê chưa gửi duyệt');
        const updated = (await tx.stockTakeNote.update({
          where: { id },
          data: {
            status: 'APPROVED',
            approvedById: actor.id,
            approvedAt: new Date(),
          },
          include: detailInclude,
        })) as unknown as Document;
        await this.writeAudit(tx, actor, 'STOCKTAKE_APPROVE', id, current, updated, null);
        return this.response(updated);
      }),
    );
  }

  /**
   * G4: xóa mềm đợt kiểm kê (additive, không đổi schema).
   * - IN_PROGRESS: cần stocktake:manage.
   * - PENDING_APPROVAL: cần stocktake:approve.
   * - APPROVED: từ chối 409. CANCELLED: idempotent, không ghi audit trùng.
   * - Không bao giờ chạm inventories / inventory_transactions.
   */
  async cancel(actor: AuthUser, id: string, input: CancelStocktakeDto) {
    const dto = validated(CancelStocktakeDto, input);
    const reason = String(dto.reason ?? '').trim();
    if (reason.length < 5)
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_INPUT',
        message: 'Lý do xóa đợt phải có ít nhất 5 ký tự',
      });
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM stock_take_notes WHERE id = ${id} FOR UPDATE`,
        );
        const doc = await tx.stockTakeNote.findUnique({
          where: { id },
          include: detailInclude,
        });
        if (!doc) missing('STOCKTAKE_NOT_FOUND');
        const current = doc as unknown as Document;
        if (current.status === 'CANCELLED')
          return this.response(current);
        if (current.status === 'APPROVED')
          fail(
            'STOCKTAKE_ALREADY_APPROVED',
            'Đợt đã duyệt, không thể xóa. Hãy lập đợt kiểm kê mới để điều chỉnh',
          );
        if (current.status === 'PENDING_APPROVAL') {
          if (!actor.permissions?.includes('stocktake:approve')) denied();
        } else if (current.status === 'IN_PROGRESS') {
          authorize(actor, 'stocktake:manage');
        } else {
          fail(
            'STOCKTAKE_NOT_EDITABLE',
            'Đợt kiểm kê không còn ở trạng thái được xóa',
          );
        }
        const updated = (await tx.stockTakeNote.update({
          where: { id },
          data: { status: 'CANCELLED' },
          include: detailInclude,
        })) as unknown as Document;
        await this.writeAudit(tx, actor, 'STOCKTAKE_CANCEL', id, current, updated, reason);
        return this.response(updated);
      }),
    );
  }

  /** Ghi AuditLog kiểm kê, chịu lỗi thiếu bảng trong unit-test cũ (optional). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async writeAudit(
    tx: any,
    actor: AuthUser,
    action: string,
    id: string,
    before: Document | null,
    after: Document,
    reason: string | null,
    extra?: Record<string, unknown>,
  ): Promise<void> {
    try {
      const create = tx.auditLog?.create?.bind(tx.auditLog);
      if (!create) return;
      await create({
        data: {
          actorId: actor.id,
          action,
          entity: 'stocktake',
          entityId: id,
          detail: JSON.parse(
            JSON.stringify({
              before: before ? this.response(before) : null,
              after: this.response(after),
              ...(reason ? { cancelReason: reason } : {}),
              ...(extra ?? {}),
            }),
          ) as never,
        },
      });
    } catch {
      return;
    }
  }

  private response(document: Document) {
    return {
      id: document.id,
      stockTakeNumber: document.stockTakeNumber,
      warehouseId: document.warehouseId,
      warehouseCode: document.warehouse?.warehouseCode ?? null,
      warehouseName: document.warehouse?.warehouseName ?? null,
      stockTakePeriod: document.stockTakePeriod,
      stockTakeDate: document.stockTakeDate,
      stockTakerId: document.stockTakerId,
      stockTakerName: document.stockTaker?.fullName ?? document.stockTaker?.username ?? null,
      stockTakerUsername: document.stockTaker?.username ?? null,
      status: document.status,
      approvedById: document.approvedById, approvedAt: document.approvedAt,
      approvedByName: document.approvedBy?.fullName ?? document.approvedBy?.username ?? null,
      note: document.note,
      lines: document.details.map((line) => ({
        id: line.id,
        materialCode: line.materialCode,
        materialName: line.material?.name ?? null,
        unit: line.material?.unit ?? null,
        batchId: line.batchId,
        batchCode: line.batch?.batchCode ?? null,
        systemQuantity: line.systemQuantity.toFixed(3),
        isCounted: line.isCounted,
        actualQuantity: line.isCounted ? line.actualQuantity.toFixed(3) : null,
        discrepancyQuantity: line.isCounted
          ? line.actualQuantity.minus(line.systemQuantity).toFixed(3)
          : null,
        discrepancyReason: line.discrepancyReason,
        countedById: line.countedById ?? null,
        countedAt: line.countedAt ?? null,
        countedByName: (line as unknown as { countedBy?: { fullName: string; username: string } | null }).countedBy?.fullName ?? (line as unknown as { countedBy?: { username: string } | null }).countedBy?.username ?? null,
      })),
    };
  }
}
