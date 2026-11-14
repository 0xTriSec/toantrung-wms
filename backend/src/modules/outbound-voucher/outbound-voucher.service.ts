import { approvalDigest } from './outbound-approval.policy';
import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import type { AuthUser } from '../../common/current-user.decorator';
import { InventoryCoreService } from '../inventory-core';
import {
  CreateOutboundVoucherDto,
  CreateRecipientDto,
  VoucherQueryDto,
} from './outbound-voucher.dto';
import {
  OUTBOUND_ADAPTERS,
  type OutboundAdapters,
  type OutboundDocument,
} from './outbound-voucher.ports';
import {
  authorize,
  denied,
  fail,
  missing,
  quantity,
  validated,
  write,
} from '../../common/validation';

@Injectable()
export class OutboundVoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryCoreService,
    @Optional()
    @Inject(OUTBOUND_ADAPTERS)
    private readonly adapters?: OutboundAdapters,
  ) {}

  private configured(): OutboundAdapters {
    if (!this.adapters)
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'OUTBOUND_ADAPTERS_UNAVAILABLE',
        message: 'Chưa kết nối adapter nghiệp vụ xuất kho',
      });
    return this.adapters;
  }

  async create(actor: AuthUser, input: CreateOutboundVoucherDto) {
    authorize(actor, 'outbound:create');
    const dto = validated(CreateOutboundVoucherDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await adapters.catalog.validateWarehouse(tx, dto.warehouseId);
        if (dto.projectId)
          await adapters.catalog.validateProject(tx, dto.projectId);
        for (const line of dto.lines)
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        await adapters.catalog.validateRecipient(tx, dto.recipientId);
        const document = await tx.goodsIssueNote.create({
          data: {
            recipientId: dto.recipientId,
            issueDate: new Date(dto.issueDate),
            warehouseId: dto.warehouseId,
            projectId: dto.projectId,
            createdById: actor.id,
            status: 'DRAFT',
            details: {
              create: dto.lines.map((line) => ({
                materialCode: line.materialCode,
                batchId: line.batchId,
                quantity: quantity(line.quantity),
              })),
            },
          },
          include: { details: true },
        });
        return this.response(document);
      }),
    );
  }

  private async scope(
    actor: AuthUser,
  ): Promise<Prisma.GoodsIssueNoteWhereInput> {
    authorize(actor, 'outbound:view');
    if (actor.role !== 'SALES') return {};
    if (!this.adapters?.policy?.salesReadScope) denied();
    const scope = await this.adapters.policy.salesReadScope(actor);
    // A broken adapter must not turn an undefined Prisma filter into full access.
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) denied();
    return scope;
  }

  async list(actor: AuthUser, input: VoucherQueryDto) {
    const where = await this.scope(actor);
    const { page, pageSize } = validated(VoucherQueryDto, input);
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.goodsIssueNote.count({ where });
        const items = await tx.goodsIssueNote.findMany({
          where,
          include: { details: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        });
        return {
          items: items.map((item) => this.response(item)),
          total,
          page,
          pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(actor: AuthUser, id: string) {
    const scope = await this.scope(actor);
    const document = await this.prisma.goodsIssueNote.findFirst({
      where: { AND: [scope, { id }] },
      include: { details: true },
    });
    if (!document) missing('OUTBOUND_NOT_FOUND');
    return this.response(document);
  }

  async confirm(actor: AuthUser, id: string) {
    authorize(actor, 'outbound:confirm');
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        // Row lock serializes confirmations of this document; Inventory Core locks balances.
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const document = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!document) missing('OUTBOUND_NOT_FOUND');
        if (document.status === 'CONFIRMED') return this.response(document);
        if (
          document.status !== 'APPROVED' ||
          !document.approvedById ||
          !document.approvedAt
        ) {
          fail('OUTBOUND_NOT_APPROVED', 'Phiếu xuất chưa được phê duyệt');
        }
        if (
          !adapters.policy ||
          (await adapters.policy.canConfirm(tx, document, actor)) !== true
        ) {
          fail(
            'APPROVAL_UNVERIFIED',
            'Chưa xác minh được phê duyệt, hợp đồng và đối tượng nhận',
          );
        }
        await adapters.catalog.validateWarehouse(tx, document.warehouseId);
        if (document.projectId)
          await adapters.catalog.validateProject(tx, document.projectId);
        if (!document.details.length)
          fail('EMPTY_OUTBOUND', 'Phiếu xuất không có vật tư');
        for (const line of document.details) {
          quantity(line.quantity.toString());
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        }
        await this.inventory.postOutbound(
          { context: tx },
          {
            sourceType: 'OUTBOUND_VOUCHER',
            sourceId: document.id,
            warehouseId: document.warehouseId,
            projectId: document.projectId,
            transactionDate: document.issueDate ?? document.createdAt,
            performedById: actor.id,
            lines: document.details.map((line) => ({
              lineKey: line.id,
              materialId: line.materialCode,
              lotId: line.batchId,
              quantity: line.quantity.toFixed(3),
            })),
          },
        );
        return this.response(
          await tx.goodsIssueNote.update({
            where: { id },
            data: { status: 'CONFIRMED' },
            include: { details: true },
          }),
        );
      }),
    );
  }

  async createRecipient(actor: AuthUser, input: CreateRecipientDto) {
    authorize(actor, 'catalog:manage');
    const dto = validated(CreateRecipientDto, input);
    return write(() =>
      this.prisma.outboundRecipient.create({
        data: { code: dto.code.trim(), name: dto.name.trim() },
      }),
    );
  }
  async listRecipients(actor: AuthUser, input: VoucherQueryDto) {
    authorize(actor, 'catalog:view');
    const { page, pageSize } = validated(VoucherQueryDto, input);
    return this.prisma.$transaction(
      async (tx) => ({
        items: await tx.outboundRecipient.findMany({
          orderBy: { code: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        total: await tx.outboundRecipient.count(),
        page,
        pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async approve(actor: AuthUser, id: string) {
    authorize(actor, 'outbound:approve');
    if (actor.role !== 'GENERAL_ACCOUNTANT' && actor.role !== 'DIRECTOR') denied();
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const doc = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: true },
        });
        if (!doc) missing('OUTBOUND_NOT_FOUND');
        if (doc.createdById === actor.id) denied();
        if (doc.status !== 'DRAFT')
          fail('OUTBOUND_NOT_DRAFT', 'Phiếu không còn ở trạng thái nháp');
        await adapters.catalog.validateWarehouse(tx, doc.warehouseId);
        for (const line of doc.details) {
          quantity(line.quantity.toString());
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        }
        const digest = await approvalDigest(tx, doc);
        if (!digest)
          fail(
            'APPROVAL_CONTEXT_MISSING',
            'Cần người nhận đang hoạt động, ngày chứng từ và công trình có hợp đồng',
          );
        return this.response(
          await tx.goodsIssueNote.update({
            where: { id },
            data: {
              status: 'APPROVED',
              approvedById: actor.id,
              approvedAt: new Date(),
              approvalDigest: digest,
            },
            include: { details: true },
          }),
        );
      }),
    );
  }

  private response(document: OutboundDocument) {
    return {
      id: document.id,
      issueNumber: document.issueNumber,
      recipientId: document.recipientId,
      issueDate: document.issueDate,
      createdAt: document.createdAt,
      warehouseId: document.warehouseId,
      projectId: document.projectId,
      status: document.status,
      createdById: document.createdById,
      approvedById: document.approvedById,
      approvedAt: document.approvedAt,
      lines: document.details.map((line) => ({
        id: line.id,
        materialCode: line.materialCode,
        batchId: line.batchId,
        quantity: line.quantity.toFixed(3),
      })),
    };
  }
}
