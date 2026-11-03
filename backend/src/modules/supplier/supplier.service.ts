import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import {
  catalogNotFound,
  handleCatalogWriteError,
  escapeCatalogSearch,
  requireCatalogUpdate,
} from '../../common/catalog.util';
import { CatalogQueryDto } from '../../common/catalog.dto';
import { CreateSupplierDto, UpdateSupplierDto } from './supplier.dto';
import type { AuthUser } from '../../common/current-user.decorator';
import { partnerScope } from '../../common/partner-scope';

@Injectable()
export class SupplierService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CatalogQueryDto, user: AuthUser) {
    const where: Prisma.SupplierWhereInput = {};
    const scope = partnerScope(user);
    if (scope.partnerId) where.code = scope.partnerId;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.q) {
      const search = escapeCatalogSearch(query.q);
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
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

  async findOne(id: string, user: AuthUser) {
    const scope = partnerScope(user);
    const record = await this.prisma.supplier.findUnique({
      where: { id, ...(scope.partnerId ? { code: scope.partnerId } : {}) },
    });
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
    requireCatalogUpdate(dto);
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
