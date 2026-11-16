import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { WarehouseQueryDto } from './warehouse.dto';

@Injectable()
export class WarehouseService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Danh sách kho để FE chọn kho khi tạo phiếu.
   *
   * Trả về UUID + code + tên + loại: FE cần UUID cho DTO phiếu
   * (warehouseId là @IsUUID('4')) nhưng báo cáo tồn / thẻ kho chỉ trả
   * warehouseCode — đây là nguồn duy nhất để nối hai bên.
   */
  async list(query: WarehouseQueryDto) {
    const where: Prisma.WarehouseWhereInput = {};

    if (query.warehouseType) {
      where.warehouseType = query.warehouseType;
    }
    if (query.q) {
      const search = query.q.trim();
      where.OR = [
        { warehouseCode: { contains: search, mode: 'insensitive' } },
        { warehouseName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.warehouse.count({ where }),
        this.prisma.warehouse.findMany({
          where,
          orderBy: [{ warehouseCode: 'asc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: {
            id: true,
            warehouseCode: true,
            warehouseName: true,
            warehouseType: true,
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { total, page: query.page, pageSize: query.pageSize, items: rows };
  }

  /** Toàn bộ kho dùng cho dropdown (không phân trang). */
  async all() {
    const rows = await this.prisma.warehouse.findMany({
      orderBy: [{ warehouseCode: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        warehouseCode: true,
        warehouseName: true,
        warehouseType: true,
      },
    });
    return { items: rows };
  }
}
