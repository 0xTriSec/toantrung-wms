import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { assertQuantityTypeAllowed } from '../../common/quantity-type.guard';
import { InventoryCoreService } from '../inventory-core';
import {
  CreateRecoveryReturnDto,
  ListRecoveryReturnsDto,
  RecoveryMaterialSuggestionDto,
  RecoveryProjectMaterialSuggestionDto,
  RecoveryReturnResponseDto,
  RecoverySummaryDto,
  UpdateRecoveryReturnDto,
} from './recovery.dto';
import { authorize, fail, missing, quantity, validated, write } from '../../common/validation';

type ReturnRow = {
  id: string;
  returnNumber: string | null;
  returnDate: Date | string | null;
  status: string | null;
  note: string | null;
  /**
   * Thời điểm TẠO phiếu (BA 2026-11-29 lần 3) — lấy từ `audit_logs`.
   * Bảng `material_returns` KHÔNG có cột `created_at` -> dùng bảng audit
   * mà module recovery ghi kèm (action RECOVERY_RETURN_CREATE).
   */
  createdAt?: Date | string | null;
  returnWarehouse?: { warehouseCode?: string; warehouseName?: string } | null;
  project?: { code?: string; name?: string } | null;
  details: Array<{
    materialCode: string;
    reconciliationQuantity: unknown;
    materialCondition: string | null;
    note: string | null;
    material?: { name?: string; unit?: string } | null;
    batch?: { batchCode?: string | null } | null;
  }>;
};

function toIsoDate(v: Date | string | null): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v ?? '');
}

/** Thời điểm tạo phiếu -> ISO-8601 đầy đủ (giữ giờ để so thứ tự chính xác). */
function toIsoTimestamp(v: Date | string | null | undefined): string | undefined {
  if (!v) return undefined;
  const date = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

function toResponse(row: ReturnRow): RecoveryReturnResponseDto {
  return {
    id: row.id,
    ...(row.returnNumber ? { returnNumber: row.returnNumber } : {}),
    returnDate: toIsoDate(row.returnDate),
    status: String(row.status ?? 'PENDING_PROCESSING'),
    ...(row.returnWarehouse?.warehouseCode ? { warehouseCode: row.returnWarehouse.warehouseCode } : {}),
    ...(row.returnWarehouse?.warehouseName ? { warehouseName: row.returnWarehouse.warehouseName } : {}),
    ...(row.project?.code ? { projectCode: row.project.code } : {}),
    ...(row.project?.name ? { projectName: row.project.name } : {}),
    ...(row.note ? { note: row.note } : {}),
    ...(row.createdAt ? { createdAt: toIsoTimestamp(row.createdAt) } : {}),
    lines: row.details
      .slice()
      .sort((a, b) => a.materialCode.localeCompare(b.materialCode))
      .map((line) => ({
        materialCode: line.materialCode,
        ...(line.material?.name ? { materialName: line.material.name } : {}),
        ...(line.material?.unit ? { unit: line.material.unit } : {}),
        ...(line.batch?.batchCode ? { lotCode: line.batch.batchCode } : {}),
        quantity: new Prisma.Decimal(line.reconciliationQuantity as never).toFixed(3),
        ...(line.materialCondition ? { materialCondition: line.materialCondition } : {}),
        ...(line.note ? { note: line.note } : {}),
      })),
  };
}

/**
 * UC07 read-only (additive, không sửa API cũ).
 * - Chỉ đọc bảng material_returns sẵn có (do Inventory Core ghi qua MATERIAL_RETURN).
 * - Không tạo/sửa/xóa phiếu, không ghi tồn — FE tự lọc kho THUHOI/RETURNS.
 * - Quyền `recovery:manage` (Kế toán kho + Kế toán tổng hợp).
 */
@Injectable()
export class RecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryCoreService,
  ) {}

  private buildWhere(query: ListRecoveryReturnsDto): Record<string, unknown> {
    const where: Record<string, unknown> = {};
    if (query.status?.trim()) where['status'] = query.status.trim();
    if (query.warehouseCode?.trim()) {
      where['returnWarehouse'] = {
        warehouseCode: query.warehouseCode.trim().toUpperCase(),
      };
    }
    if (query.q?.trim()) {
      where['returnNumber'] = { contains: query.q.trim(), mode: 'insensitive' };
    }
    return where;
  }

  async list(
    _actor: AuthUser,
    query: ListRecoveryReturnsDto,
  ): Promise<{ items: RecoveryReturnResponseDto[]; total: number; page: number; pageSize: number }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.buildWhere(query);
    const prismaAny = this.prisma as unknown as {
      materialReturn: {
        count: (a: unknown) => Promise<number>;
        findMany: (a: unknown) => Promise<ReturnRow[]>;
      };
    };
    const [total, rows] = await Promise.all([
      prismaAny.materialReturn.count({ where }).catch(() => 0),
      prismaAny.materialReturn
        .findMany({
          where,
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ returnDate: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        })
        .catch(() => []),
    ]);
    // Thời điểm TẠO phiếu (BA 2026-11-29 lần 3): bảng `material_returns`
    // không có `created_at` -> lấy từ `audit_logs` (module recovery ghi
    // action RECOVERY_RETURN_CREATE, entity_id = material_returns.id).
    // Bảng kê phiếu nhập kho cần "phiếu tạo sau lên trên" -> phải có mốc này.
    const createdAtById = await this.loadCreatedAtMap(rows.map((r) => r.id));
    return {
      items: rows.map((row) =>
        toResponse(
          row.createdAt
            ? row
            : { ...row, createdAt: createdAtById.get(row.id) ?? null },
        ),
      ),
      total,
      page,
      pageSize,
    };
  }

  /**
   * Bản đồ `material_return.id` -> thời điểm tạo phiếu (đọc từ audit log).
   *
   * Dùng `auditLog` model của Prisma nếu có; nếu không thì trả bản đồ rỗng
   * (KHÔNG làm hỏng endpoint -> client cũ vẫn nhận đủ field cũ).
   */
  private async loadCreatedAtMap(
    ids: string[],
  ): Promise<Map<string, Date | string>> {
    if (!ids.length) return new Map();
    const prismaAny = this.prisma as unknown as {
      auditLog?: {
        findMany: (a: unknown) => Promise<
          Array<{ entityId: string; createdAt: Date | string }>
        >;
      };
    };
    if (!prismaAny.auditLog) return new Map();
    try {
      const logs = await prismaAny.auditLog.findMany({
        where: { entity: 'recovery-return', entityId: { in: ids } },
        select: { entityId: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
      const map = new Map<string, Date | string>();
      for (const log of logs) {
        if (!map.has(log.entityId)) map.set(log.entityId, log.createdAt);
      }
      return map;
    } catch {
      return new Map();
    }
  }

  async findOne(_actor: AuthUser, id: string): Promise<RecoveryReturnResponseDto> {
    const prismaAny = this.prisma as unknown as {
      materialReturn: { findUnique: (a: unknown) => Promise<ReturnRow | null> };
    };
    const row = await prismaAny.materialReturn
      .findUnique({
        where: { id },
        include: {
          returnWarehouse: true,
          project: true,
          details: { include: { material: true, batch: true } },
        },
      })
      .catch(() => null);
    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy phiếu thu hồi',
      });
    }
    return toResponse(row);
  }

  async summary(_actor: AuthUser): Promise<RecoverySummaryDto> {
    void _actor;
    const prismaAny = this.prisma as unknown as {
      materialReturn: {
        count: (a: unknown) => Promise<number>;
        findMany: (a: unknown) => Promise<ReturnRow[]>;
        groupBy?: (a: unknown) => Promise<Array<{ status: string | null; _count: { _all: number } }>>;
      };
    };
    const [total, recent] = await Promise.all([
      prismaAny.materialReturn.count({}).catch(() => 0),
      prismaAny.materialReturn
        .findMany({
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ returnDate: 'desc' }, { id: 'asc' }],
          take: 5,
        })
        .catch(() => []),
    ]);
    let byStatus: Array<{ status: string; count: number }> = [];
    try {
      if (typeof prismaAny.materialReturn.groupBy === 'function') {
        const grouped = await prismaAny.materialReturn.groupBy({
          by: ['status'],
          _count: { _all: true },
        });
        byStatus = grouped.map((g) => ({
          status: String(g.status ?? 'PENDING_PROCESSING'),
          count: g._count._all,
        }));
      }
    } catch {
      byStatus = [];
    }
    return { total, byStatus, recent: recent.map(toResponse) };
  }

  // ---------------------------------------------------------------------------
  // BA 2026-11-29 — Tạo phiếu thu hồi vật tư về kho thu hồi.
  //
  // Vì sao KHÔNG dùng `POST /inbound-vouchers`:
  //   Phiếu nhập kho BẮT BUỘC có `supplierId` (NCC) — BE validate tra bảng
  //   `suppliers` (active) và DB có FK NOT NULL. Nhưng vật tư thu hồi về từ
  //   CÔNG TRÌNH, không từ NCC. Bảng `material_returns` đã mô hình hóa đúng
  //   nghiệp vụ này: `project_id` (công trình) + `return_warehouse_id` (kho
  //   thu hồi), KHÔNG cần nhà cung cấp.
  //
  // Hợp đồng API mới, additive — KHÔNG đụng API phiếu nhập kho cũ.
  // ---------------------------------------------------------------------------

  private async resolveRecoveryWarehouse(
    tx: Prisma.TransactionClient,
    idOrCode: string,
  ): Promise<{ id: string; code: string }> {
    const warehouse = await tx.warehouse.findFirst({
      where: { OR: [{ id: idOrCode }, { warehouseCode: idOrCode }] },
      select: { id: true, warehouseCode: true, warehouseType: true },
    });
    if (!warehouse) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_WAREHOUSE',
        message: 'Kho không tồn tại',
      });
    }
    // Chỉ kho thu hồi mới nhận vật tư thu hồi (RETURN).
    if (warehouse.warehouseType !== 'RETURNS') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_RECOVERY_WAREHOUSE',
        message: 'Chỉ kho thu hồi mới nhận vật tư thu hồi',
      });
    }
    return { id: warehouse.id, code: warehouse.warehouseCode };
  }

  private async resolveRecoveryProject(
    tx: Prisma.TransactionClient,
    idOrCode: string,
  ): Promise<{ id: string; code: string }> {
    const project = await tx.projectSite.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      select: { id: true, code: true, isActive: true },
    });
    if (!project?.isActive) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PROJECT',
        message: 'Công trình không hợp lệ',
      });
    }
    return { id: project.id, code: project.code };
  }

  /**
   * Tạo phiếu thu hồi + ghi tồn vào kho thu hồi trong CÙNG transaction.
   *
   * `postReturn` của Inventory Core ghi bút toán `MATERIAL_RETURN` với chiều
   * `RETURN` → cộng tồn vào kho đích (kho thu hồi), khớp `material_returns`.
   */
  async create(
    actor: AuthUser,
    input: CreateRecoveryReturnDto,
  ): Promise<RecoveryReturnResponseDto> {
    authorize(actor, 'recovery:manage');
    const dto = validated(CreateRecoveryReturnDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));

    return write(() =>
      this.prisma.$transaction(async (tx) => {
        const warehouse = await this.resolveRecoveryWarehouse(tx, dto.warehouseId);
        const project = await this.resolveRecoveryProject(tx, dto.projectId);

        // Chuẩn hóa số phiếu: viết hoa, bỏ khoảng trắng thừa.
        const returnNumber = dto.returnNumber?.trim().toUpperCase() || null;
        if (returnNumber) {
          const duplicate = await tx.materialReturn.findUnique({
            where: { returnNumber },
            select: { id: true },
          });
          if (duplicate) {
            fail('DOCUMENT_EXISTS', 'Số phiếu thu hồi đã tồn tại');
          }
        }

        // Chuẩn hóa vật tư + lô: tồn tại mới cho phép, và lô phải thuộc vật tư.
        const detailIds: string[] = [];
        const postingLines: Array<{
          lineKey: string;
          materialId: string;
          lotId: string | null;
          quantity: string;
        }> = [];

        for (const [index, line] of dto.lines.entries()) {
          const material = await tx.material.findFirst({
            where: { OR: [{ id: line.materialCode }, { code: line.materialCode }] },
            select: { code: true, isActive: true },
          });
          if (!material?.isActive) {
            throw new BadRequestException({
              statusCode: 400,
              code: 'INVALID_MATERIAL',
              message: 'Vật tư không hợp lệ',
            });
          }
          // H1 (BA 2026-12-07): báo lỗi SỚM khi tạo/sửa phiếu thu hồi — vật tư
          // `INTEGER` không được thu hồi bằng số thập phân.
          await assertQuantityTypeAllowed(tx, [
            {
              materialCode: material.code,
              quantity: line.quantity,
              lineLabel: `dòng ${index + 1}`,
            },
          ]);

          const lotCode = line.lotCode?.trim();
          let batchId: string | null = null;
          if (lotCode) {
            const batch = await tx.batch.findFirst({
              where: {
                materialCode: material.code,
                OR: [{ id: lotCode }, { batchCode: lotCode }],
              },
              select: { id: true },
            });
            if (!batch) {
              throw new BadRequestException({
                statusCode: 400,
                code: 'INVALID_BATCH',
                message: 'Mã lô không thuộc vật tư',
              });
            }
            batchId = batch.id;
          }

          detailIds.push(randomUUID());
          postingLines.push({
            lineKey: String(index + 1),
            materialId: material.code,
            lotId: batchId,
            quantity: line.quantity,
          });
        }

        const returnId = randomUUID();
        await tx.materialReturn.create({
          data: {
            id: returnId,
            ...(returnNumber ? { returnNumber } : {}),
            projectId: project.id,
            returnWarehouseId: warehouse.id,
            returnDate: new Date(dto.returnDate),
            returnedById: actor.id,
            status: 'PENDING_PROCESSING',
            ...(dto.note ? { note: dto.note } : {}),
            details: {
              // KHÔNG set `returnId` ở nested create — Prisma tự gắn khóa ngoại
              // từ cha (set `returnId` thủ công -> PrismaClientValidationError
              // "Unknown argument `returnId`").
              create: dto.lines.map((line, index) => ({
                id: detailIds[index],
                materialCode: postingLines[index].materialId,
                batchId: postingLines[index].lotId,
                reconciliationQuantity: new Prisma.Decimal(line.quantity),
                materialCondition: line.materialCondition ?? 'usable',
                ...(line.note ? { note: line.note } : {}),
              })),
            },
          },
        });

        // Ghi tồn kho thu hồi — cùng transaction, lỗi thì rollback toàn bộ.
        await this.inventory.postReturn(
          { context: tx },
          {
            sourceType: 'MATERIAL_RETURN',
            sourceId: returnId,
            warehouseId: warehouse.id,
            transactionDate: dto.returnDate,
            performedById: actor.id,
            projectId: project.id,
            lines: postingLines,
          },
        );

        const created = await tx.materialReturn.findUnique({
          where: { id: returnId },
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
        });
        if (!created) missing('RECOVERY_RETURN_NOT_FOUND');

        // Ghi NHẬT KÝ HOẠT ĐỘNG (BA 2026-11-29 lần 2).
        //
        // Vì sao cần: `/audit-log` đọc bảng `audit_logs`. Nếu module recovery
        // KHÔNG ghi audit thì mọi thao tác thu hồi vật tư vô hình với kế toán
        // — không ai thấy "ai đã thu hồi vật tư gì, công trình nào".
        //
        // Ghi trong CÙNG transaction với `materialReturn.create` + `postReturn`
        // -> nếu ghi audit lỗi thì rollback cả phiếu thu hồi (không để lệch
        // sổ cái với nhật ký). Đúng pattern của `outbound-voucher.service.ts`.
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'RECOVERY_RETURN_CREATE',
            entity: 'recovery-return',
            entityId: returnId,
            detail: JSON.parse(
              JSON.stringify({
                before: null,
                after: {
                  returnNumber: returnNumber ?? null,
                  returnDate: dto.returnDate,
                  status: 'PENDING_PROCESSING',
                  warehouseCode: warehouse.code,
                  projectCode: project.code,
                  lines: dto.lines.map((line) => ({
                    materialCode: line.materialCode,
                    quantity: line.quantity,
                    materialCondition: line.materialCondition ?? 'usable',
                  })),
                },
              }),
            ) as never,
          },
        });

        return toResponse(created as unknown as ReturnRow);
      }),
    );
  }

  /**
   * ĐIỀU CHỈNH PHIẾU THU HỒI (BA 2026-11-29 lần 6) — sửa TẠI CHỖ phiếu gốc.
   *
   * Vì sao KHÔNG lập phiếu mới (bút toán đỏ):
   *   Phiếu thu hồi là CHỨNG TỪ NGHIỆP VỤ mà kế toán dùng để đối chiếu với
   *   công trình. Nghiệp vụ của BA: bấm "Điều chỉnh" để SỬA số lượng/tình
   *   trạng vật tư của phiếu đó, GIỮ NGUYÊN số chứng từ (TH12345), và
   *   `/audit-log` phải ghi lại đúng thao tác đó. Lập phiếu mới (TH12347) sẽ
   *   làm sổ cái lệch với bảng kê và khiến kế toán không biết phiếu nào còn
   *   hiệu lực -> đây chính là lỗi logic BA phản ánh.
   *
   * Cơ chế (đúng kỹ thuật kế toán — "điều chỉnh tại chỗ có đảo bút toán"):
   *   1. ĐẢO bút toán cũ: xoá `inventory_transactions` của phiếu và TRỪ lại
   *      đúng số lượng đã ghi vào `inventories` (RETURN = đã cộng tồn).
   *   2. CẬP NHẬT `material_returns` + thay `material_return_details`.
   *   3. GHI LẠI bút toán mới theo dữ liệu sau điều chỉnh.
   *   4. Ghi `audit_logs` action `RECOVERY_RETURN_UPDATE` kèm before/after.
   *
   * Tất cả trong CÙNG transaction -> lỗi ở bước nào thì rollback trọn vẹn,
   * không để lệch sổ cái (giống pattern `outbound-voucher.service.ts`).
   *
   * Bất biến: `returnNumber` KHÔNG đổi (số chứng từ là định danh nghiệp vụ).
   */
  async update(
    actor: AuthUser,
    id: string,
    input: UpdateRecoveryReturnDto,
  ): Promise<RecoveryReturnResponseDto> {
    authorize(actor, 'recovery:manage');
    const dto = validated(UpdateRecoveryReturnDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));

    return write(() =>
      this.prisma.$transaction(async (tx) => {
        // 1. Nạp phiếu gốc (kèm kho, công trình, dòng vật tư, bút toán).
        const existing = await tx.materialReturn.findUnique({
          where: { id },
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
            inventoryTransactions: true,
          },
        });
        if (!existing) missing('RECOVERY_RETURN_NOT_FOUND');
        if (existing.status === 'CANCELLED') {
          throw new BadRequestException({
            statusCode: 400,
            code: 'RECOVERY_RETURN_CANCELLED',
            message: 'Phiếu thu hồi đã hủy, không thể điều chỉnh',
          });
        }

        const before = this.snapshot(existing);

        // 2. Kho + công trình (giữ nguyên nếu payload không đổi).
        const warehouse = await this.resolveRecoveryWarehouse(
          tx,
          dto.warehouseId ?? existing.returnWarehouseId,
        );
        const project = await this.resolveRecoveryProject(
          tx,
          dto.projectId ?? existing.projectId ?? '',
        );
        const returnDate = dto.returnDate ?? toIsoDate(existing.returnDate);

        // 3. Chuẩn hóa vật tư + lô (giống `create`) + chuẩn bị dòng mới.
        const detailIds: string[] = [];
        const postingLines: Array<{
          lineKey: string;
          materialId: string;
          lotId: string | null;
          quantity: string;
        }> = [];

        for (const [index, line] of dto.lines.entries()) {
          const material = await tx.material.findFirst({
            where: { OR: [{ id: line.materialCode }, { code: line.materialCode }] },
            select: { code: true, isActive: true },
          });
          if (!material?.isActive) {
            throw new BadRequestException({
              statusCode: 400,
              code: 'INVALID_MATERIAL',
              message: 'Vật tư không hợp lệ',
            });
          }
          // H1 (BA 2026-12-07): báo lỗi SỚM khi tạo/sửa phiếu thu hồi — vật tư
          // `INTEGER` không được thu hồi bằng số thập phân.
          await assertQuantityTypeAllowed(tx, [
            {
              materialCode: material.code,
              quantity: line.quantity,
              lineLabel: `dòng ${index + 1}`,
            },
          ]);

          const lotCode = line.lotCode?.trim();
          let batchId: string | null = null;
          if (lotCode) {
            const batch = await tx.batch.findFirst({
              where: {
                materialCode: material.code,
                OR: [{ id: lotCode }, { batchCode: lotCode }],
              },
              select: { id: true },
            });
            if (!batch) {
              throw new BadRequestException({
                statusCode: 400,
                code: 'INVALID_BATCH',
                message: 'Mã lô không thuộc vật tư',
              });
            }
            batchId = batch.id;
          }

          detailIds.push(randomUUID());
          postingLines.push({
            lineKey: String(index + 1),
            materialId: material.code,
            lotId: batchId,
            quantity: line.quantity,
          });
        }

        // 4. ĐẢO bút toán cũ — TRỜI tồn đúng số lượng đã ghi.
        //
        // Bút toán `RETURN` đã CỘNG `closing_stock` + `total_imported` tại kho
        // thu hồi. Muốn ghi lại số lượng mới thì phải hoàn số cũ trước,
        // nếu không tồn sẽ bị cộng dồn (sai sổ cái).
        await this.reverseInventoryPosting(tx, existing, existing.inventoryTransactions);

        // 5. Xoá bút toán cũ + thay dòng vật tư cũ.
        await tx.inventoryTransaction.deleteMany({
          where: { sourceType: 'MATERIAL_RETURN', sourceId: id },
        });
        await tx.materialReturnDetail.deleteMany({ where: { returnId: id } });

        // 6. Cập nhật phiếu (giữ nguyên `returnNumber`).
        await tx.materialReturn.update({
          where: { id },
          data: {
            projectId: project.id,
            returnWarehouseId: warehouse.id,
            returnDate: new Date(returnDate),
            ...(dto.note !== undefined ? { note: dto.note } : {}),
            details: {
              create: dto.lines.map((line, index) => ({
                id: detailIds[index],
                materialCode: postingLines[index].materialId,
                batchId: postingLines[index].lotId,
                reconciliationQuantity: new Prisma.Decimal(line.quantity),
                materialCondition: line.materialCondition ?? 'usable',
                ...(line.note ? { note: line.note } : {}),
              })),
            },
          },
        });

        // 7. Ghi lại bút toán mới theo dữ liệu sau điều chỉnh.
        await this.inventory.postReturn(
          { context: tx },
          {
            sourceType: 'MATERIAL_RETURN',
            sourceId: id,
            warehouseId: warehouse.id,
            transactionDate: returnDate,
            performedById: actor.id,
            projectId: project.id,
            lines: postingLines,
          },
        );

        const updated = await tx.materialReturn.findUnique({
          where: { id },
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
        });
        if (!updated) missing('RECOVERY_RETURN_NOT_FOUND');

        const after = this.snapshot(updated);

        // 8. Ghi NHẬT KÝ HOẠT ĐỘNG — để `/audit-log` hiện đúng thao tác
        //    "Điều chỉnh phiếu thu hồi" (trước đây thao tác này vô hình).
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'RECOVERY_RETURN_UPDATE',
            entity: 'recovery-return',
            entityId: id,
            detail: JSON.parse(JSON.stringify({ before, after })) as never,
          },
        });

        return toResponse(updated as unknown as ReturnRow);
      }),
    );
  }

  /**
   * HỦY PHIẾU THU HỒI (BA 2026-11-30) — hủy TẠI CHỖ, giữ nguyên số chứng từ.
   *
   * Phiếu thu hồi đã ghi tồn NGAY khi tạo (RETURN cộng `closing_stock` +
   * `total_imported` tại kho THUHOI). Hủy phiếu phải ĐẢO bút toán đó trong
   * CÙNG transaction rồi mới chuyển `status = 'CANCELLED'`; nếu không tồn
   * kho sẽ bị cộng dồn dù phiếu đã hủy.
   *
   * Bất biến: KHÔNG xoá dòng `material_returns`, KHÔNG đổi `returnNumber`
   * (số chứng từ là định danh nghiệp vụ) -> bảng kê vẫn hiện phiếu với
   * nhãn "Đã hủy" và `/audit-log` ghi `RECOVERY_RETURN_CANCEL`.
   */
  async cancel(actor: AuthUser, id: string, reason?: string): Promise<RecoveryReturnResponseDto> {
    authorize(actor, 'recovery:manage');

    return write(() =>
      this.prisma.$transaction(async (tx) => {
        const existing = await tx.materialReturn.findUnique({
          where: { id },
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
            inventoryTransactions: true,
          },
        });
        if (!existing) missing('RECOVERY_RETURN_NOT_FOUND');
        if (existing.status === 'CANCELLED') {
          throw new BadRequestException({
            statusCode: 400,
            code: 'RECOVERY_RETURN_CANCELLED',
            message: 'Phiếu thu hồi đã hủy, không thể hủy lần nữa',
          });
        }

        const before = this.snapshot(existing);

        // 1. Đảo bút toán tăng tồn (dùng chung helper với `update`).
        await this.reverseInventoryPosting(tx, existing, existing.inventoryTransactions);

        // 2. Xoá BÚT TOÁN cũ; GIỮ LẠI `material_return_details`.
        //
        // BA 2026-11-30: nếu xoá cả dòng chứng từ thì `GET /recovery/returns`
        // trả `lines: []`, FE `flatMap` không tạo được row -> phiếuBIẾN MẤT
        // khỏi bảng kê sau khi hủy (lỗi nghiêm trọng). Chứng từ đã hủy vẫn
        // phải hiện nhãn "Đã hủy" để kế toán đối chiếu lịch sử. Tồn kho đã
        // được đảo ở bước 1 nên dòng chỉ còn ý nghĩa lịch sử, không ghi tồn.
        await tx.inventoryTransaction.deleteMany({
          where: { sourceType: 'MATERIAL_RETURN', sourceId: id },
        });

        const cancelled = await tx.materialReturn.update({
          where: { id },
          data: { status: 'CANCELLED' },
          include: {
            returnWarehouse: true,
            project: true,
            details: { include: { material: true, batch: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'RECOVERY_RETURN_CANCEL',
            entity: 'recovery-return',
            entityId: id,
            detail: JSON.parse(JSON.stringify({
              before,
              after: this.snapshot(cancelled),
              reason: reason?.trim() || 'Hủy phiếu thu hồi',
            })) as never,
          },
        });

        return toResponse(cancelled as unknown as ReturnRow);
      }),
    );
  }

  /**
   * Ảnh chụp dữ liệu phiếu thu hồi (dùng cho `before`/`after` của audit log).
   *
   * Giữ đúng shape với `after` của `RECOVERY_RETURN_CREATE` để FE đọc
   * `detail.after.returnNumber` / `detail.after.status` một kiểu duy nhất.
   */
  private snapshot(row: {
    returnNumber?: string | null;
    status?: string | null;
    note?: string | null;
    returnDate?: Date | string | null;
    returnWarehouse?: { warehouseCode?: string | null } | null;
    project?: { code?: string | null } | null;
    details?: Array<{
      materialCode: string;
      reconciliationQuantity: unknown;
      materialCondition?: string | null;
    }>;
  }): Record<string, unknown> {
    return {
      returnNumber: row.returnNumber ?? null,
      returnDate: toIsoDate(row.returnDate ?? null),
      status: String(row.status ?? 'PENDING_PROCESSING'),
      warehouseCode: row.returnWarehouse?.warehouseCode ?? null,
      projectCode: row.project?.code ?? null,
      note: row.note ?? null,
      lines: (row.details ?? []).map((line) => ({
        materialCode: line.materialCode,
        quantity: new Prisma.Decimal(line.reconciliationQuantity as never).toFixed(3),
        materialCondition: line.materialCondition ?? 'usable',
      })),
    };
  }

  /**
   * ĐẢO bút toán tồn kho của một phiếu thu hồi (hoàn số đã ghi).
   *
   * Bút toán `RETURN` đã cộng `closing_stock` + `total_imported`. Để ghi
   * lại số lượng mới, phải TRỪ đúng số đã cộng — theo đúng cặp
   * (kho, vật tư, lô) của từng bút toán.
   *
   * Dùng raw SQL để cập nhật `inventories` theo `batch_key` (khoá duy nhất
   * `(warehouse_id, material_code, batch_key)`) — giống `applyBalanceDelta`
   * của Inventory Core, nên tồn kho luôn khớp với sổ cái.
   */
  private async reverseInventoryPosting(
    tx: Prisma.TransactionClient,
    returnRow: { id: string },
    transactions: Array<{
      warehouseId: string;
      materialCode: string;
      batchId: string | null;
      quantity: Prisma.Decimal;
      transactionType: string;
    }>,
  ): Promise<void> {
    // Gom theo (kho, vật tư, lô) để gộp nhiều dòng cùng vật tư/lô.
    const grouped = new Map<
      string,
      { warehouseId: string; materialCode: string; batchId: string | null; total: Prisma.Decimal }
    >();
    for (const row of transactions) {
      // Chỉ đảo bút toán tăng tồn (RETURN). Bút toán khác (nếu có) thì bỏ qua.
      if (row.transactionType !== 'RETURN') continue;
      const batchId = row.batchId ?? null;
      const key = `${row.warehouseId}:${row.materialCode}:${batchId ?? ''}`;
      const current = grouped.get(key);
      if (current) {
        current.total = current.total.plus(row.quantity);
      } else {
        grouped.set(key, {
          warehouseId: row.warehouseId,
          materialCode: row.materialCode,
          batchId,
          total: row.quantity,
        });
      }
    }
    for (const entry of grouped.values()) {
      const batchKey = entry.batchId ?? '';
      const changed = await tx.$queryRaw<Array<{ closing_stock: Prisma.Decimal }>>(Prisma.sql`
        UPDATE "inventories"
        SET "total_imported" = COALESCE("total_imported", 0) - ${entry.total},
            "closing_stock" = COALESCE("closing_stock", 0) - ${entry.total},
            "updated_at" = CURRENT_TIMESTAMP
        WHERE "warehouse_id" = ${entry.warehouseId}
          AND "material_code" = ${entry.materialCode}
          AND "batch_key" = ${batchKey}
        RETURNING "closing_stock"
      `);
      if (!changed.length) {
        throw new BadRequestException({
          statusCode: 409,
          code: 'INVENTORY_UPDATE_FAILED',
          message: 'Không thể hoàn bút toán tồn kho để điều chỉnh phiếu thu hồi',
        });
      }
    }
  }

  /**
   * Gợi ý vật tư có thể thu hồi (BA 2026-11-29).
   *
   * Nguồn: tồn hiện có tại các kho thu hồi (`warehouse_type = 'RETURNS'`)
   * + vật tư đã từng xuất cho công trình (để biết vật tư nào của công
   * trình nào đang cần thu hồi).
   *
   * Read-only: không ghi tồn, không sửa dữ liệu.
   */
  async suggestMaterials(
    actor: AuthUser,
    params: { projectId?: string; q?: string } = {},
  ): Promise<RecoveryMaterialSuggestionDto[]> {
    authorize(actor, 'recovery:manage');

    const search = params.q?.trim();
    const projectFilter = params.projectId?.trim();

    // Công trình (nếu có) để gắn projectCode vào gợi ý.
    let projectCode: string | undefined;
    let projectName: string | undefined;
    if (projectFilter) {
      const project = await this.prisma.projectSite
        .findFirst({
          where: { OR: [{ id: projectFilter }, { code: projectFilter }] },
          select: { code: true, name: true },
        })
        .catch(() => null);
      projectCode = project?.code;
      projectName = project?.name;
    }

    const prismaAny = this.prisma as unknown as {
      inventory: {
        findMany: (a: unknown) => Promise<
          Array<{
            materialCode: string;
            closingStock: unknown;
            warehouse?: { warehouseCode?: string } | null;
            material?: { name?: string; unit?: string } | null;
          }>
        >;
      };
      inventoryTransaction: {
        findMany: (a: unknown) => Promise<
          Array<{
            materialCode: string;
            projectId: string | null;
            project?: { code?: string; name?: string } | null;
          }>
        >;
      };
    };

    // 1) Vật tư đang còn tồn tại kho thu hồi.
    const stockRows = await prismaAny.inventory
      .findMany({
        where: {
          closingStock: { gt: 0 },
          ...(search ? { materialCode: { contains: search, mode: 'insensitive' } } : {}),
          warehouse: { warehouseType: 'RETURNS' },
        },
        include: { warehouse: true, material: true },
        orderBy: { materialCode: 'asc' },
        take: 200,
      })
      .catch(() => []);

    // 2) Vật tư đã xuất cho công trình (có thể đã hết tồn kho thu hồi).
    const projectRows = projectFilter
      ? await prismaAny.inventoryTransaction
          .findMany({
            where: {
              projectId: projectFilter,
              ...(search ? { materialCode: { contains: search, mode: 'insensitive' } } : {}),
            },
            include: { project: true },
            orderBy: { materialCode: 'asc' },
            take: 200,
          })
          .catch(() => [])
      : [];

    const suggestions = new Map<string, RecoveryMaterialSuggestionDto>();

    for (const row of stockRows) {
      suggestions.set(row.materialCode, {
        materialCode: row.materialCode,
        ...(row.material?.name ? { materialName: row.material.name } : {}),
        ...(row.material?.unit ? { unit: row.material.unit } : {}),
        ...(row.warehouse?.warehouseCode ? { warehouseCode: row.warehouse.warehouseCode } : {}),
        availableQuantity: new Prisma.Decimal(row.closingStock as never).toFixed(3),
        suggestedCondition: 'usable',
        ...(projectCode ? { projectCode, ...(projectName ? { projectName } : {}) } : {}),
      });
    }

    for (const row of projectRows) {
      const existing = suggestions.get(row.materialCode);
      if (existing) {
        // Đã có trong kho thu hồi — chỉ bổ sung thông tin công trình nếu thiếu.
        if (!existing.projectCode && row.project?.code) {
          existing.projectCode = row.project.code;
          if (row.project.name) existing.projectName = row.project.name;
        }
        continue;
      }
      suggestions.set(row.materialCode, {
        materialCode: row.materialCode,
        availableQuantity: '0',
        suggestedCondition: 'usable',
        ...(row.project?.code
          ? { projectCode: row.project.code, ...(row.project.name ? { projectName: row.project.name } : {}) }
          : {}),
      });
    }

    return Array.from(suggestions.values()).slice(0, 200);
  }

  // ---------------------------------------------------------------------------
  // BA 2026-11-29 — Gợi ý vật tư thu hồi THEO MỘT CÔNG TRÌNH.
  //
  // Nhu cầu BA: "Công trình đó đã nhập gì? thì hiển thị gợi ý những cái đã
  // nhập đó để thu hồi lại, không cần điền thủ công".
  //
  // Nguồn sự thật (read-only, không ghi tồn):
  //  1. Vật tư đã XUẤT cho công trình — `goods_issue_details` join
  //     `goods_issue_notes.project_id`. Đây là nguồn chính: vật tư đã đưa
  //     đi công trình thì mới cần thu hồi lại.
  //  2. Vật tư đã NHẬP cho công trình — `goods_receipt_details` join
  //     `goods_receipt_notes.project_id` (mua bổ sung cho công trình).
  //  3. Số lượng ĐÃ THU HỒI về — `material_return_details` join
  //     `material_returns.project_id` → trừ ra để biết còn thu hồi được bao nhiêu.
  //
  // Không đụng API cũ: chỉ đọc, thêm route mới.
  // ---------------------------------------------------------------------------
  async suggestProjectMaterials(
    actor: AuthUser,
    projectRef: string,
  ): Promise<RecoveryProjectMaterialSuggestionDto[]> {
    authorize(actor, 'recovery:manage');

    const ref = (projectRef ?? '').trim();
    if (!ref) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PROJECT',
        message: 'Thiếu mã công trình để gợi ý vật tư thu hồi',
      });
    }

    const project = await this.prisma.projectSite
      .findFirst({
        where: { OR: [{ id: ref }, { code: ref }] },
        select: { id: true, code: true },
      })
      .catch(() => null);
    if (!project) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PROJECT',
        message: 'Công trình không hợp lệ',
      });
    }

    const prismaAny = this.prisma as unknown as {
      goodsIssueNote: {
        findMany: (a: unknown) => Promise<
          Array<{
            id: string;
            details: Array<{
              materialCode: string;
              quantity: unknown;
              batch?: { batchCode?: string | null } | null;
            }>;
          }>
        >;
      };
      goodsReceiptNote: {
        findMany: (a: unknown) => Promise<
          Array<{
            id: string;
            details: Array<{
              materialCode: string;
              quantity: unknown;
              batch?: { batchCode?: string | null } | null;
            }>;
          }>
        >;
      };
      materialReturn: {
        findMany: (a: unknown) => Promise<
          Array<{
            id: string;
            details: Array<{
              materialCode: string;
              reconciliationQuantity: unknown;
              batch?: { batchCode?: string | null } | null;
            }>;
          }>
        >;
      };
      inventory: {
        findMany: (a: unknown) => Promise<
          Array<{
            materialCode: string;
            closingStock: unknown;
            batch?: { batchCode?: string | null } | null;
            material?: { name?: string; unit?: string } | null;
          }>
        >;
      };
      material: {
        findMany: (a: unknown) => Promise<
          Array<{ code: string; name?: string; unit?: string }>
        >;
      };
    };

    const [issueNotes, receiptNotes, returnNotes] = await Promise.all([
      // 1) Vật tư đã xuất cho công trình.
      prismaAny.goodsIssueNote
        .findMany({
          where: { projectId: project.id },
          include: { details: { include: { batch: true } } },
        })
        .catch(() => []),
      // 2) Vật tư đã nhập cho công trình.
      prismaAny.goodsReceiptNote
        .findMany({
          where: { projectId: project.id },
          include: { details: { include: { batch: true } } },
        })
        .catch(() => []),
      // 3) Vật tư đã thu hồi về từ công trình.
      prismaAny.materialReturn
        .findMany({
          where: { projectId: project.id },
          include: { details: { include: { batch: true } } },
        })
        .catch(() => []),
    ]);

    type Bucket = {
      issued: Prisma.Decimal;
      received: Prisma.Decimal;
      returned: Prisma.Decimal;
      lotCode?: string;
    };
    const buckets = new Map<string, Bucket>();
    const bucketOf = (materialCode: string): Bucket => {
      let bucket = buckets.get(materialCode);
      if (!bucket) {
        bucket = { issued: new Prisma.Decimal(0), received: new Prisma.Decimal(0), returned: new Prisma.Decimal(0) };
        buckets.set(materialCode, bucket);
      }
      return bucket;
    };

    const addLot = (bucket: Bucket, lotCode?: string | null) => {
      // Ghi nhớ lô gợi ý (lô đầu tiên có số lượng > 0) để thu hồi đúng lô.
      if (!bucket.lotCode && lotCode) bucket.lotCode = lotCode;
    };

    for (const note of issueNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.issued = bucket.issued.add(new Prisma.Decimal(line.quantity as never));
        addLot(bucket, line.batch?.batchCode ?? null);
      }
    }
    for (const note of receiptNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.received = bucket.received.add(new Prisma.Decimal(line.quantity as never));
        addLot(bucket, line.batch?.batchCode ?? null);
      }
    }
    for (const note of returnNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.returned = bucket.returned.add(
          new Prisma.Decimal(line.reconciliationQuantity as never),
        );
      }
    }

    if (buckets.size === 0) return [];

    // Tồn hiện có tại kho thu hồi cho các vật tư gợi ý (theo lô nếu có).
    const stockRows = await prismaAny.inventory
      .findMany({
        where: {
          closingStock: { gt: 0 },
          materialCode: { in: Array.from(buckets.keys()) },
          warehouse: { warehouseType: 'RETURNS' },
        },
        include: { batch: true, material: true },
      })
      .catch(() => []);

    const stockByCode = new Map<string, Prisma.Decimal>();
    for (const row of stockRows) {
      stockByCode.set(
        row.materialCode,
        (stockByCode.get(row.materialCode) ?? new Prisma.Decimal(0)).add(
          new Prisma.Decimal(row.closingStock as never),
        ),
      );
    }

    // Tên + đơn vị vị tư cho phần hiển thị (tránh FE phải tra danh mục).
    const materialRows = await prismaAny.material
      .findMany({ where: { code: { in: Array.from(buckets.keys()) } } })
      .catch(() => []);
    const metaByCode = new Map(
      materialRows.map((row) => [
        row.code,
        { name: row.name, unit: row.unit },
      ]),
    );

    return Array.from(buckets.entries())
      .map(([materialCode, bucket]) => {
        // Còn thu hồi được = đã xuất cho CT (đã nhập cho CT không tính vào
        // lượng đã đưa đi, nên không trừ vào).
        const recoverable = Prisma.Decimal.max(
          bucket.issued.sub(bucket.returned),
          new Prisma.Decimal(0),
        );
        const meta = metaByCode.get(materialCode);
        return {
          materialCode,
          ...(meta?.name ? { materialName: meta.name } : {}),
          ...(meta?.unit ? { unit: meta.unit } : {}),
          issuedQuantity: bucket.issued.toFixed(3),
          returnedQuantity: bucket.returned.toFixed(3),
          recoverableQuantity: recoverable.toFixed(3),
          ...(stockByCode.has(materialCode)
            ? { availableQuantity: stockByCode.get(materialCode)!.toFixed(3) }
            : {}),
          suggestedCondition: 'usable',
          ...(bucket.lotCode ? { suggestedLotCode: bucket.lotCode } : {}),
        } satisfies RecoveryProjectMaterialSuggestionDto;
      })
      .sort((a, b) => {
        // Ưu tiên vật tư CÒN THU HỒI ĐƯỢC (khác 0) lên đầu.
        const left = Number(a.recoverableQuantity ?? 0);
        const right = Number(b.recoverableQuantity ?? 0);
        if (right !== left) return right - left;
        return a.materialCode.localeCompare(b.materialCode);
      });
  }
}
