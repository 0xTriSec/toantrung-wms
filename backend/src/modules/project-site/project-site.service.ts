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
import {
  CreateProjectSiteDto,
  UpdateProjectSiteDto,
} from './project-site.dto';

@Injectable()
export class ProjectSiteService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CatalogQueryDto) {
    const where: Prisma.ProjectSiteWhereInput = {};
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
        this.prisma.projectSite.count({ where }),
        this.prisma.projectSite.findMany({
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
    const record = await this.prisma.projectSite.findUnique({ where: { id } });
    if (!record) catalogNotFound('công trình');
    return record;
  }

  async create(dto: CreateProjectSiteDto) {
    try {
      return await this.prisma.projectSite.create({ data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'công trình');
    }
  }

  async update(id: string, dto: UpdateProjectSiteDto) {
    requireCatalogUpdate(dto);
    try {
      return await this.prisma.projectSite.update({ where: { id }, data: dto });
    } catch (error) {
      handleCatalogWriteError(error, 'công trình');
    }
  }

  // Keep IDs, codes and existing references. PATCH isActive=true restores the record.
  async deactivate(id: string) {
    return this.update(id, { isActive: false });
  }
}
