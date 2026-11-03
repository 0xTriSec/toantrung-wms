import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import {
  catalogNotFound,
  handleCatalogWriteError,
  escapeCatalogSearch,
  requireCatalogUpdate,
} from '../../common/catalog.util';
import {
  CreateMaterialDto,
  UpdateMaterialDto,
  MaterialQueryDto,
} from './material-catalog.dto';

@Injectable()
export class MaterialCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: MaterialQueryDto) {
    const where: Prisma.MaterialWhereInput = {};
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.q) {
      const search = escapeCatalogSearch(query.q);
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { spctCode: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (query.spctCode !== undefined)
      where.spctCode = { equals: query.spctCode, mode: 'insensitive' };
    if (query.category !== undefined)
      where.category = { equals: query.category, mode: 'insensitive' };
    if (query.unit !== undefined)
      where.unit = { equals: query.unit, mode: 'insensitive' };
    const [total, items] = await this.prisma.$transaction(
      [
        this.prisma.material.count({ where }),
        this.prisma.material.findMany({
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
    const record = await this.prisma.material.findUnique({ where: { id } });
    if (!record) catalogNotFound('vật tư');
    return record;
  }

  async create(dto: CreateMaterialDto) {
    try {
      return await this.prisma.material.create({ data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'vật tư');
    }
  }

  async update(id: string, dto: UpdateMaterialDto) {
    requireCatalogUpdate(dto);
    try {
      return await this.prisma.material.update({ where: { id }, data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'vật tư');
    }
  }

  // Keep IDs, codes and existing references. PATCH isActive=true restores the record.
  async deactivate(id: string) {
    return this.update(id, { isActive: false });
  }
}
