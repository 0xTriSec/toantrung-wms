import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import {
  catalogNotFound,
  handleCatalogWriteError,
} from '../../common/catalog.util';
import { CatalogQueryDto } from '../../common/catalog.dto';
import { CreateSupplierDto, UpdateSupplierDto } from './supplier.dto';

@Injectable()
export class SupplierService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CatalogQueryDto) {
    const where: Prisma.SupplierWhereInput = {};
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.q) {
      where.OR = [
        { code: { contains: query.q, mode: 'insensitive' } },
        { name: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await this.prisma.$transaction(
      [
        this.prisma.supplier.count({ where }),
        this.prisma.supplier.findMany({
          where,
          orderBy: [{ code: 'asc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { total, page: query.page, pageSize: query.pageSize, items };
  }

  async findOne(id: string) {
    const record = await this.prisma.supplier.findUnique({ where: { id } });
    if (!record) catalogNotFound('nhà cung cấp');
    return record;
  }

  async create(dto: CreateSupplierDto) {
    try {
      return await this.prisma.supplier.create({ data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'nhà cung cấp');
    }
  }

  async update(id: string, dto: UpdateSupplierDto) {
    try {
      return await this.prisma.supplier.update({ where: { id }, data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'nhà cung cấp');
    }
  }

  // Keep IDs, codes and existing references. PATCH isActive=true restores the record.
  async deactivate(id: string) {
    return this.update(id, { isActive: false });
  }
}
