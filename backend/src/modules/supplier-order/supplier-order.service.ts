import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { partnerScope } from '../../common/partner-scope';
import { ListSupplierOrdersDto, SupplierOrderResponseDto } from './supplier-order.dto';

function toResponse(row: {
  id: string;
  receiptNumber: string | null;
  receivedDate: Date | null;
  status: string;
  note: string | null;
  warehouse?: { warehouseCode?: string; warehouseName?: string } | null;
  supplier?: { code?: string; name?: string } | null;
  details: Array<{
    materialCode: string;
    quantity: unknown;
    material?: { name?: string; unit?: string } | null;
    batch?: { batchCode?: string | null } | null;
  }>;
}): SupplierOrderResponseDto {
  const iso =
    row.receivedDate instanceof Date
      ? row.receivedDate.toISOString().slice(0, 10)
      : String(row.receivedDate ?? '');
  return {
    id: row.id,
    ...(row.receiptNumber ? { receiptNumber: row.receiptNumber } : {}),
    receivedDate: iso,
    ...(row.warehouse?.warehouseCode ? { warehouseCode: row.warehouse.warehouseCode } : {}),
    ...(row.warehouse?.warehouseName ? { warehouseName: row.warehouse.warehouseName } : {}),
    ...(row.supplier?.code ? { supplierCode: row.supplier.code } : {}),
    ...(row.supplier?.name ? { supplierName: row.supplier.name } : {}),
    status: (row.status === 'CONFIRMED' ? 'CONFIRMED' : row.status === 'CANCELLED' ? 'CANCELLED' : 'DRAFT') as
      | 'DRAFT'
      | 'CONFIRMED'
      | 'CANCELLED',
    ...(row.note ? { note: row.note } : {}),
    lines: row.details
      .slice()
      .sort((a, b) => a.materialCode.localeCompare(b.materialCode))
      .map((line) => ({
        materialCode: line.materialCode,
        ...(line.material?.name ? { materialName: line.material.name } : {}),
        ...(line.material?.unit ? { unit: line.material.unit } : {}),
        ...(line.batch?.batchCode ? { lotCode: line.batch.batchCode } : {}),
        quantity: new Prisma.Decimal(line.quantity as never).toFixed(3),
      })),
  };
}

@Injectable()
export class SupplierOrderService {
  constructor(private readonly prisma: PrismaService) {}

  private requirePartnerId(user: AuthUser): string {
    const scope = partnerScope(user);
    if (!scope.partnerId) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Tài khoản nhà cung cấp thiếu mã đối tượng',
      });
    }
    return scope.partnerId;
  }

  private async resolveSupplierId(partnerId: string): Promise<string> {
    const supplier = await this.prisma.supplier.findFirst({
      where: { code: partnerId },
      select: { id: true },
    });
    if (!supplier) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy nhà cung cấp',
      });
    }
    return supplier.id;
  }

  async list(
    user: AuthUser,
    query: ListSupplierOrdersDto,
  ): Promise<{ items: SupplierOrderResponseDto[]; total: number; page: number; pageSize: number }> {
    const partnerId = this.requirePartnerId(user);
    const supplierId = await this.resolveSupplierId(partnerId);
    const where: Prisma.GoodsReceiptNoteWhereInput = { supplierId };
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.goodsReceiptNote.count({ where }),
        this.prisma.goodsReceiptNote.findMany({
          where,
          include: {
            warehouse: true,
            supplier: true,
            details: { include: { material: true, batch: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items: rows.map((row) => toResponse(row as never)),
      total,
      page,
      pageSize,
    };
  }

  async findOne(user: AuthUser, id: string): Promise<SupplierOrderResponseDto> {
    const partnerId = this.requirePartnerId(user);
    const supplierId = await this.resolveSupplierId(partnerId);
    const row = await this.prisma.goodsReceiptNote.findFirst({
      where: { id, supplierId },
      include: {
        warehouse: true,
        supplier: true,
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
    return toResponse(row as never);
  }
}
