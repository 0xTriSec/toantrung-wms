import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { partnerScope } from '../../common/partner-scope';
import {
  ListSupplierPortalOrdersDto,
  SupplierPortalOrderDto,
  SupplierPortalSummaryDto,
} from './supplier-portal.dto';

type PortalRow = {
  id: string;
  receiptNumber: string | null;
  receivedDate: Date | null;
  createdAt?: Date | string | null;
  note?: string | null;
  status: string;
  version: number;
  supplier?: { code?: string; name?: string } | null;
  warehouse?: { warehouseCode?: string; warehouseName?: string } | null;
  details: Array<{
    materialCode: string;
    quantity: unknown;
    material?: { name?: string; unit?: string } | null;
    batch?: { batchCode?: string | null } | null;
  }>;
};

function toPortalResponse(row: PortalRow): SupplierPortalOrderDto {
  const iso =
    row.receivedDate instanceof Date
      ? row.receivedDate.toISOString().slice(0, 10)
      : String(row.receivedDate ?? '');
  // Cổng NCC thấy đơn từ lúc kho gửi (ORDERED) để xác nhận + giao hàng.
  // DRAFT là nháp nội bộ chưa gửi -> coi như không tồn tại (404 / bỏ qua).
  const status =
    row.status === 'ORDERED'
      ? ('ORDERED' as const)
      : row.status === 'DELIVERING'
        ? ('DELIVERING' as const)
        : row.status === 'CONFIRMED'
          ? ('CONFIRMED' as const)
          : row.status === 'CANCELLED'
            ? ('CANCELLED' as const)
            : null;
  if (!status) {
    throw new NotFoundException({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy đơn hàng',
    });
  }
  return {
    id: row.id,
    ...(row.receiptNumber ? { receiptNumber: row.receiptNumber } : {}),
    receivedDate: iso,
    ...(row.createdAt instanceof Date
      ? { createdAt: row.createdAt.toISOString() }
      : typeof row.createdAt === 'string' && row.createdAt
        ? { createdAt: row.createdAt }
        : {}),
    ...(row.supplier?.code ? { supplierCode: row.supplier.code } : {}),
    ...(row.supplier?.name ? { supplierName: row.supplier.name } : {}),
    ...(row.warehouse?.warehouseCode ? { warehouseCode: row.warehouse.warehouseCode } : {}),
    ...(row.warehouse?.warehouseName ? { warehouseName: row.warehouse.warehouseName } : {}),
    ...(row.note ? { note: row.note } : {}),
    status,
    version: row.version ?? 1,
    lines: row.details
      .slice()
      .sort((a, b) => a.materialCode.localeCompare(b.materialCode))
      .map((line) => {
        const unitPrice =
          (line as unknown as { unitPrice?: unknown }).unitPrice instanceof Prisma.Decimal
            ? ((line as unknown as { unitPrice: Prisma.Decimal }).unitPrice.toFixed(2))
            : undefined;
        return {
          materialCode: line.materialCode,
          ...(line.material?.name ? { materialName: line.material.name } : {}),
          ...(line.material?.unit ? { unit: line.material.unit } : {}),
          ...(line.batch?.batchCode ? { lotCode: line.batch.batchCode } : {}),
          ...(unitPrice !== undefined ? { unitPrice } : {}),
          quantity: new Prisma.Decimal(line.quantity as never).toFixed(3),
        };
      }),
  };
}

/**
 * Cổng NCC: NCC tự xác nhận + giao hàng, kho không bấm hộ.
 * - Phạm vi LUÔN từ @CurrentUser().partnerId, TUYỆT ĐỐI không nhận mã NCC từ client.
 * - Thấy ORDERED (chờ NCC giao) / DELIVERING (kho đang kiểm) / CONFIRMED / CANCELLED.
 *   DRAFT là nháp nội bộ chưa gửi -> không bao giờ xuất hiện.
 * - Đơn của NCC khác trả 404 (không 403, tránh lộ sự tồn tại).
 * - Không giá vốn, không tồn nội bộ, không người lập nội bộ, không ghi chú nội bộ.
 */
@Injectable()
export class SupplierPortalService {
  constructor(private readonly prisma: PrismaService) {}

  private scopePartnerId(user: AuthUser): string | null {
    try {
      const scope = partnerScope(user);
      return scope.partnerId ?? null;
    } catch {
      return null;
    }
  }

  private async resolveSupplierId(partnerId: string): Promise<string | null> {
    const supplier = await this.prisma.supplier.findFirst({
      where: { code: partnerId },
      select: { id: true },
    });
    return supplier?.id ?? null;
  }

  private buildWhere(
    supplierId: string,
    query: ListSupplierPortalOrdersDto,
  ): Prisma.GoodsReceiptNoteWhereInput {
    const where: Prisma.GoodsReceiptNoteWhereInput = { supplierId };
    // Cổng NCC thấy từ ORDERED (đơn đã gửi) trở đi; DRAFT là nháp nội bộ chưa gửi -> ẩn.
    const statuses = query.status
      ? [query.status]
      : ['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'];
    where.status = { in: statuses };
    if (query.from || query.to) {
      const gte = query.from ? new Date(`${query.from}T00:00:00.000Z`) : undefined;
      const lte = query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined;
      if ((gte && Number.isNaN(gte.getTime())) || (lte && Number.isNaN(lte.getTime()))) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'BAD_REQUEST',
          message: 'Khoảng ngày không hợp lệ (YYYY-MM-DD)',
        });
      }
      if (gte && lte && gte > lte) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'BAD_REQUEST',
          message: 'Từ ngày phải <= đến ngày',
        });
      }
      where.receivedDate = { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
    }
    const q = query.q?.trim();
    if (q) {
      where.receiptNumber = { contains: q, mode: 'insensitive' };
    }
    return where;
  }

  async list(
    user: AuthUser,
    query: ListSupplierPortalOrdersDto,
  ): Promise<{ items: SupplierPortalOrderDto[]; total: number; page: number; pageSize: number }> {
    // Vai trò khác (dù có token) không được dùng cổng NCC: kiểm tra TRƯỚC partnerId.
    if (user.role !== 'SUPPLIER') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Không đủ quyền',
      });
    }
    const partnerId = this.scopePartnerId(user);
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 50);
    if (!partnerId) {
      // GĐ3: tài khoản không liên kết được NCC nào -> danh sách rỗng, không 500, không lộ dữ liệu khác.
      return { items: [], total: 0, page, pageSize };
    }
    const supplierId = await this.resolveSupplierId(partnerId);
    if (!supplierId) {
      return { items: [], total: 0, page, pageSize };
    }
    const where = this.buildWhere(supplierId, query);
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.goodsReceiptNote.count({ where }),
        this.prisma.goodsReceiptNote.findMany({
          where,
          include: {
            supplier: true,
            warehouse: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const items: SupplierPortalOrderDto[] = [];
    for (const row of rows as unknown as PortalRow[]) {
      try {
        items.push(toPortalResponse(row));
      } catch {
        // Bỏ qua DRAFT/PENDING lọt lưới (fail-closed, không hiện nháp).
      }
    }
    return { items, total, page, pageSize };
  }

  async findOne(user: AuthUser, id: string): Promise<SupplierPortalOrderDto> {
    const partnerId = this.scopePartnerId(user);
    if (!partnerId || user.role !== 'SUPPLIER') {
      // Tránh lộ sự tồn tại: NCC khác / vai trò khác đều 404 tại chi tiết.
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    const supplierId = await this.resolveSupplierId(partnerId);
    if (!supplierId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    const row = await this.prisma.goodsReceiptNote.findFirst({
      where: {
        id,
        supplierId,
        status: { in: ['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'] },
      },
      include: {
        supplier: true,
        warehouse: true,
        details: { include: { material: true, batch: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    return toPortalResponse(row as unknown as PortalRow);
  }

  async summary(user: AuthUser): Promise<SupplierPortalSummaryDto> {
    const partnerId = this.scopePartnerId(user);
    if (!partnerId || user.role !== 'SUPPLIER') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Không đủ quyền',
      });
    }
    const supplierId = await this.resolveSupplierId(partnerId);
    if (!supplierId) {
      return { total: 0, confirmed: 0, cancelled: 0, ordered: 0, delivering: 0, recent: [] };
    }
    // Cổng NCC thấy từ ORDERED trở đi (đơn đã gửi); DRAFT nháp nội bộ ẩn hẳn.
    const base: Prisma.GoodsReceiptNoteWhereInput = {
      supplierId,
      status: { in: ['ORDERED', 'DELIVERING', 'CONFIRMED', 'CANCELLED'] },
    };
    const [total, ordered, delivering, confirmed, cancelled, recentRows] = await this.prisma.$transaction([
      this.prisma.goodsReceiptNote.count({ where: base }),
      this.prisma.goodsReceiptNote.count({ where: { ...base, status: 'ORDERED' } }),
      this.prisma.goodsReceiptNote.count({ where: { ...base, status: 'DELIVERING' } }),
      this.prisma.goodsReceiptNote.count({ where: { ...base, status: 'CONFIRMED' } }),
      this.prisma.goodsReceiptNote.count({ where: { ...base, status: 'CANCELLED' } }),
      this.prisma.goodsReceiptNote.findMany({
        where: base,
        include: {
          supplier: true,
          warehouse: true,
          details: { include: { material: true, batch: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 5,
      }),
    ]);
    const recent: SupplierPortalOrderDto[] = [];
    for (const row of recentRows as unknown as PortalRow[]) {
      try {
        recent.push(toPortalResponse(row));
      } catch {
        // bỏ qua nháp lọt lưới
      }
    }
    return { total, confirmed, cancelled, ordered, delivering, recent };
  }

  /**
   * NCC tự bấm "Xác nhận & giao hàng": ORDERED -> DELIVERING.
   * - Phạm vi từ partnerId, đúng đơn của mình, đúng version (optimistic-lock).
   * - KHÔNG ghi tồn, chỉ đổi trạng thái để kho xuống kiểm nhận tại kho.
   * - DRAFT/CONFIRMED/CANCELLED/DELIVERING không giao lại được (409 khi sai trạng thái/version).
   */
  async deliver(user: AuthUser, id: string, version: number): Promise<SupplierPortalOrderDto> {
    if (user.role !== 'SUPPLIER') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    const partnerId = this.scopePartnerId(user);
    if (!partnerId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    const supplierId = await this.resolveSupplierId(partnerId);
    if (!supplierId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    const updated = await this.prisma.goodsReceiptNote.updateMany({
      where: { id, supplierId, status: 'ORDERED', version },
      data: { status: 'DELIVERING', version: version + 1 },
    });
    if (!updated.count) {
      // Phân biệt 404 (không tồn tại / khác NCC) với 409 (sai trạng thái/version)
      // để FE báo đúng: hết hàng / đã giao rồi / version cũ cần tải lại.
      const existing = await this.prisma.goodsReceiptNote.findFirst({
        where: { id, supplierId },
        select: { id: true, status: true, version: true },
      });
      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Không tìm thấy đơn hàng',
        });
      }
      throw new BadRequestException({
        statusCode: 409,
        code: 'INVALID_TRANSITION',
        message:
          existing.status !== 'ORDERED'
            ? 'Đơn không ở trạng thái chờ giao hàng'
            : 'Đơn đã thay đổi, vui lòng tải lại rồi giao lại',
      });
    }
    const row = await this.prisma.goodsReceiptNote.findFirst({
      where: { id, supplierId },
      include: {
        supplier: true,
        warehouse: true,
        details: { include: { material: true, batch: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng',
      });
    }
    return toPortalResponse(row as unknown as PortalRow);
  }
}
