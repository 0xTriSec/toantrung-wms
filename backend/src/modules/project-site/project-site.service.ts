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

  /**
   * Vật tư đã gắn với công trình (BA 2026-11-29).
   *
   * Read-only, không ghi gì. Nguồn:
   *  - phiếu XUẤT cho công trình (`goods_issue_notes.project_id`)
   *  - phiếu NHẬP cho công trình (`goods_receipt_notes.project_id`)
   *  - phiếu THU HỒI từ công trình (`material_returns.project_id`)
   *
   * Mục đích: cho kế toán thấy ngay công trình này đã nhập/xuất gì, và còn
   * bao nhiêu có thể thu hồi về kho thu hồi.
   */
  async materials(id: string) {
    const project = await this.prisma.projectSite.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!project) catalogNotFound('công trình');

    const [issueNotes, receiptNotes, returnNotes] = await Promise.all([
      this.prisma.goodsIssueNote.findMany({
        where: { projectId: id },
        select: {
          id: true,
          details: {
            select: { materialCode: true, quantity: true },
          },
        },
      }),
      this.prisma.goodsReceiptNote.findMany({
        where: { projectId: id },
        select: {
          id: true,
          details: {
            select: { materialCode: true, quantity: true },
          },
        },
      }),
      this.prisma.materialReturn.findMany({
        where: { projectId: id },
        select: {
          id: true,
          details: {
            select: { materialCode: true, reconciliationQuantity: true },
          },
        },
      }),
    ]);

    type Bucket = {
      issued: Prisma.Decimal;
      received: Prisma.Decimal;
      returned: Prisma.Decimal;
      issueIds: Set<string>;
      receiptIds: Set<string>;
    };
    const buckets = new Map<string, Bucket>();
    const bucketOf = (materialCode: string): Bucket => {
      let bucket = buckets.get(materialCode);
      if (!bucket) {
        bucket = {
          issued: new Prisma.Decimal(0),
          received: new Prisma.Decimal(0),
          returned: new Prisma.Decimal(0),
          issueIds: new Set<string>(),
          receiptIds: new Set<string>(),
        };
        buckets.set(materialCode, bucket);
      }
      return bucket;
    };

    for (const note of issueNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.issued = bucket.issued.add(new Prisma.Decimal(line.quantity));
        bucket.issueIds.add(note.id);
      }
    }
    for (const note of receiptNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.received = bucket.received.add(new Prisma.Decimal(line.quantity));
        bucket.receiptIds.add(note.id);
      }
    }
    for (const note of returnNotes) {
      for (const line of note.details ?? []) {
        const bucket = bucketOf(line.materialCode);
        bucket.returned = bucket.returned.add(
          new Prisma.Decimal(line.reconciliationQuantity),
        );
      }
    }

    if (buckets.size === 0) return { items: [], total: 0 };

    const materials = await this.prisma.material.findMany({
      where: { code: { in: Array.from(buckets.keys()) } },
      select: { code: true, name: true, unit: true },
    });
    const metaByCode = new Map(materials.map((row) => [row.code, row]));

    const items = Array.from(buckets.entries())
      .map(([materialCode, bucket]) => {
        const meta = metaByCode.get(materialCode);
        const recoverable = Prisma.Decimal.max(
          bucket.issued.sub(bucket.returned),
          new Prisma.Decimal(0),
        );
        return {
          materialCode,
          ...(meta?.name ? { materialName: meta.name } : {}),
          ...(meta?.unit ? { unit: meta.unit } : {}),
          issuedQuantity: bucket.issued.toFixed(3),
          receivedQuantity: bucket.received.toFixed(3),
          returnedQuantity: bucket.returned.toFixed(3),
          recoverableQuantity: recoverable.toFixed(3),
          issueCount: bucket.issueIds.size,
          receiptCount: bucket.receiptIds.size,
        };
      })
      .sort((a, b) => {
        // Ưu tiên vật tư còn thu hồi được, rồi theo số lượng đã xuất.
        const left = Number(a.recoverableQuantity);
        const right = Number(b.recoverableQuantity);
        if (right !== left) return right - left;
        const issued = Number(b.issuedQuantity) - Number(a.issuedQuantity);
        if (issued !== 0) return issued;
        return a.materialCode.localeCompare(b.materialCode);
      });

    return { items, total: items.length };
  }
}
